#!/usr/bin/env node
/**
 * review-gate — автоматический код-ревью гейт на переходе задачи борда `review → testing`
 * и продолжение цепочки `testing → QA/deploy → done`.
 *
 * Гейт работает в две стороны:
 *   PostToolUse (толкает)  — как только задача переведена в `review`, требует немедленно
 *                            запустить агента `code-review-gate`; как только она оказалась
 *                            в `testing` — требует запустить QA/приёмку (`board-reviewer`).
 *                            Ревью и приёмка перестают быть «по требованию пользователя».
 *   PreToolUse  (держит)   — блокирует `status=testing` без свежего вердикта `pass`,
 *                            чтобы задачу нельзя было протащить в QA мимо ревью.
 *
 * Режимы:
 *   (stdin JSON)                       hook для `metravel_task_update` (Pre + Post).
 *   record --task <id> --verdict pass|changes_requested [--findings N] [--note "..."]
 *          [--paths <a,b,…> | --paths-file <файл>] [--base <rev>]
 *                                      Пишет вердикт агента `code-review-gate` с отпечатком diff'а.
 *   show --task <id>                   Печатает состояние вердикта (exit 0 = пропустит, 1 = нет).
 *
 * Вердикты живут в `.codex-temp/review-gate/<task_id>.json` (ignored-папка) того рабочего дерева,
 * где шло ревью. Хук запускается из основного чекаута (`CLAUDE_PROJECT_DIR`), а работа в
 * harness-worktree `.claude/worktrees/*` пишет вердикт в своё дерево, поэтому вердикт задачи ищется
 * во всех рабочих деревьях репозитория (`git worktree list`, #3472): берётся самый свежий по
 * `recorded_at`, и отпечаток считается в том дереве, где он записан. `pass` из другого дерева
 * действует, только когда проверенные blob'ы совпадают с `origin/main` (код `unpushed` иначе).
 * Ответ хука и `show` называют дерево, если оно не то, из которого запущен хук.
 * Scope вердикта — карта `path → blob-hash`. Отпечаток `fingerprint` считается по содержимому
 * ровно этих путей, а при проверке пересчитывается по той же карте, поэтому обязательные для
 * перехода в `testing` `git add`/`commit`/`push origin main` и `git pull --ff-only` чужих
 * коммитов вердикт НЕ ломают, а любая правка содержимого проверенных файлов — ломает.
 *
 * Два режима scope:
 *   paths (`--paths` / `--paths-file`, #3371) — scope = пути ЗАДАЧИ. Файл входит в отпечаток
 *     всегда; каталог раскрывается в свои изменённые и untracked файлы и запоминается: новый
 *     незакоммиченный файл в нём после ревью ломает вердикт. Незакоммиченные пути вне scope —
 *     чужие (соседняя сессия в общем дереве): вердикт их не видит и ими не ломается. Коммитить
 *     после `pass` надо тем же списком путей.
 *   tree (без флагов, прежнее поведение) — scope = всё, что отличается от базиса ревью (`base` =
 *     merge-base `origin/main` и HEAD на момент записи): изменённые tracked-файлы и untracked.
 *     Любой новый незакоммиченный файл вне scope после ревью ломает вердикт — в общем дереве
 *     это и чужие файлы (REVIEW-GATE-FINGERPRINT-FOREIGN-WORKTREE-001), поэтому режим оставлен
 *     только для совместимости и для чекаута с одной сессией.
 *
 * Явный базис (`record … --paths-file <список> --base <rev>`, #3371, доработка 21.11.2026): базис
 * по умолчанию — merge-base `origin/main` и HEAD. После `push` он равен HEAD, все пути задачи с
 * ним совпадают, и запись отклоняется защитой «ни один путь не отличается от базиса». Между тем
 * перезаписать вердикт бывает нужно именно тогда: слияние или rebase на ушедший `origin/main`
 * принесли чужие строки в файл из scope, blob изменился, вердикт `stale`. `--base <sha до коммита
 * задачи>` считает защиту и раскрытие каталогов от названного коммита, отпечаток — по содержимому
 * рабочего дерева, как всегда. Базис обязан быть коммитом-предком HEAD, и от него обязан
 * отличаться каждый путь списка; в вердикт пишутся `base_explicit: true` и `base_distance`.
 *
 * Внутренняя ошибка хука на входе в `testing` — отказ с инструкцией, а не пропуск (#3472): переход
 * без проверки открывал бы гейт именно тогда, когда он сломан. Остальные вызовы (PostToolUse,
 * неразобранный вход) ошибка не блокирует — там блокировать нечего, а борд вставать не должен.
 *
 * Аварийный обход: REVIEW_GATE_BYPASS=1 (пишется в systemMessage, чтобы обход был видимым).
 * Максимальный возраст вердикта: REVIEW_GATE_MAX_AGE_HOURS (по умолчанию 24).
 */

import { boardToolName, decodeBoardResponse, fetchBoardTask, isBoardError } from './board-tool.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const GATE_DIR_REL = '.codex-temp/review-gate';
const TARGET_TOOL = 'metravel_task_update';
const GUARDED_STATUS = 'testing';
const REVIEW_STATUS = 'review';
const DEFAULT_MAX_AGE_HOURS = 24;
const REVIEWER_AGENT = 'code-review-gate';
const ACCEPTANCE_AGENT = 'board-reviewer';

function git(args, cwd, input) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      ...(input === undefined ? { stdio: ['ignore', 'pipe', 'ignore'] } : { input, stdio: ['pipe', 'pipe', 'ignore'] }),
    });
  } catch {
    return '';
  }
}

function repoRoot() {
  const fromEnv = process.env.CLAUDE_PROJECT_DIR;
  if (fromEnv) return fromEnv;
  const top = git(['rev-parse', '--show-toplevel'], process.cwd()).trim();
  return top || process.cwd();
}

/** Срок жизни вердикта в часах. Мусор в переменной давал `NaN`, и вердикт не истекал никогда. */
function maxAgeHours() {
  const raw = process.env.REVIEW_GATE_MAX_AGE_HOURS;
  if (raw === undefined || raw === '') return DEFAULT_MAX_AGE_HOURS;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error(`REVIEW_GATE_MAX_AGE_HOURS=${raw}: нужно положительное число часов`);
  }
  return hours;
}

/** Рабочие деревья репозитория: `root` первым, за ним остальные из `git worktree list`. */
function gateRoots(root) {
  const real = (dir) => {
    try {
      return realpathSync(dir);
    } catch {
      return path.resolve(dir);
    }
  };
  const roots = [root];
  const seen = new Set([real(root)]);
  for (const line of git(['worktree', 'list', '--porcelain'], root).split('\n')) {
    if (!line.startsWith('worktree ')) continue;
    const dir = line.slice('worktree '.length);
    if (seen.has(real(dir))) continue;
    seen.add(real(dir));
    roots.push(dir);
  }
  return roots;
}

/** Верхняя граница scope: больше путей в одном вердикте не бывает (защита от мусорного дерева). */
const SCOPE_CAP = 2000;

/**
 * Базис ревью: merge-base `origin/main` и HEAD на момент записи вердикта (при HEAD == origin/main
 * это сам `origin/main`). Пинуется в вердикт, чтобы push задачи в `main` не сдвигал базис и не
 * «протухал» уже пройденное ревью.
 *
 * Почему не просто `origin/main`: если HEAD отстал от него (соседняя сессия запушила раньше),
 * diff с `origin/main` показывает «обратные» чужие коммиты, которых в дереве ещё нет, и
 * последующий `git pull --ff-only` менял отпечаток без единой правки задачи (#2456, 18.10.2026).
 */
function resolveBase(root) {
  const origin = git(['rev-parse', '--verify', '--quiet', 'origin/main'], root).trim();
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD'], root).trim();
  if (origin && head) {
    const common = git(['merge-base', origin, head], root).trim();
    if (common) return common;
  }
  return origin || head || 'empty';
}

/** Явный базис `record --base <rev>`: существующий коммит-предок HEAD, иначе запись отклоняется. */
function resolveExplicitBase(root, rev) {
  const sha = rev.startsWith('-') ? '' : git(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], root).trim();
  if (!sha) throw new Error(`--base ${rev}: такого коммита в репозитории нет`);
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD'], root).trim();
  if (!head || git(['merge-base', sha, head], root).trim() !== sha) {
    throw new Error(`--base ${rev} (${sha.slice(0, 12)}) не предок HEAD: базис — коммит, от которого задача ушла (sha до коммита задачи или merge-base с origin/main)`);
  }
  return sha;
}

function zList(output) {
  return output.split('\0').filter(Boolean);
}

/** Пути рабочего дерева, отличающиеся от базиса: изменённые и удалённые tracked-файлы плюс
 *  untracked (не ignored) — ровно тот набор, который видит ревьюер. */
function diffPaths(root, base) {
  const tracked = zList(git(['diff', '--no-renames', '--name-only', '-z', base, '--'], root));
  const untracked = zList(git(['ls-files', '--others', '--exclude-standard', '-z'], root));
  return [...new Set([...tracked, ...untracked])].sort();
}

/** Незакоммиченные пути: изменённые/удалённые относительно HEAD (индекс и дерево) плюс untracked. */
function uncommittedPaths(root) {
  const tracked = zList(git(['diff', 'HEAD', '--no-renames', '--name-only', '-z', '--'], root));
  const untracked = zList(git(['ls-files', '--others', '--exclude-standard', '-z'], root));
  return [...new Set([...tracked, ...untracked])].sort();
}

/** blob-id содержимого файла рабочего дерева (как `git hash-object` без фильтров): один и тот же
 *  и до, и после `git add`/`commit`. Симлинк хэшируется по цели, отсутствующий файл — `deleted`,
 *  каталог и прочее — `unreadable`. */
function blobHash(root, file) {
  const abs = path.join(root, file);
  let stat;
  try {
    stat = lstatSync(abs);
  } catch {
    return 'deleted';
  }
  let content;
  try {
    if (stat.isSymbolicLink()) content = Buffer.from(readlinkSync(abs));
    else if (stat.isFile()) content = readFileSync(abs);
    else return 'unreadable';
  } catch {
    return 'unreadable';
  }
  return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
}

/**
 * Отпечаток scope: sha256 над `base` и картой `path → blob-hash` для переданных путей.
 *
 * Считается по содержимому, поэтому `git add`, `commit`, `push origin main` и `pull --ff-only`
 * чужих коммитов отпечаток не меняют: тот же файл с тем же содержимым даёт тот же blob-hash.
 * Меняет отпечаток только новая правка проверенных файлов после ревью — ровно это гейт и ловит.
 */
function fingerprintScope(root, base, paths) {
  const entries = {};
  const lines = [`base:${base}`, `paths:${paths.length}`];
  for (const file of paths) {
    entries[file] = blobHash(root, file);
    lines.push(`${file}\t${entries[file]}`);
  }
  return {
    fingerprint: `sha256:${createHash('sha256').update(lines.join('\n')).digest('hex')}`,
    entries,
  };
}

/** Scope режима `tree` на момент записи вердикта: всё, что отличается от базиса. */
function recordScope(root, base) {
  return fingerprintScope(root, base, diffPaths(root, base).slice(0, SCOPE_CAP));
}

const SCOPE_MODE_PATHS = 'paths';

/** Путь задачи → posix-путь от корня репозитория; `null`, если он пустой или выходит за корень. */
function normalizeTaskPath(root, raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const relative = path.relative(root, path.resolve(root, text)).split(path.sep).join('/');
  if (!relative || relative === '..' || relative.startsWith('../') || path.isAbsolute(relative)) return null;
  return relative;
}

/** Список путей задачи из `--paths a,b` и/или `--paths-file <файл>` (по одному в строке, `#` — комментарий). */
function readTaskPaths(root, args) {
  const raw = [];
  if (typeof args.paths === 'string') raw.push(...args.paths.split(/[,\n]/));
  if (typeof args['paths-file'] === 'string') {
    const file = path.resolve(root, args['paths-file']);
    raw.push(...readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => !line.trim().startsWith('#')));
  }
  const cleaned = raw.map((item) => item.trim()).filter(Boolean);
  const invalid = cleaned.filter((item) => !normalizeTaskPath(root, item));
  if (invalid.length) throw new Error(`путь задачи вне репозитория: ${listPaths(invalid)}`);
  return [...new Set(cleaned.map((item) => normalizeTaskPath(root, item)))].sort();
}

function isDirectory(root, file) {
  try {
    return lstatSync(path.join(root, file)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Scope режима `paths`: объявленные файлы плюс раскрытые каталоги задачи.
 *
 * Опечатка в пути не должна давать пустой отпечаток, который «пройдёт» при любом коде, поэтому
 * путь обязан существовать в дереве либо в базисе (удалённый задачей файл), а каталог — содержать
 * хотя бы один изменённый или untracked файл.
 */
function recordTaskScope(root, base, declared, explicitBase = false) {
  const changed = diffPaths(root, base);
  const files = new Set();
  const dirs = [];
  const unknown = [];
  for (const item of declared) {
    // Тип в базисе нужен для удалённого задачей: каталога в дереве уже нет, а его файлы — в diff'е.
    const baseType = git(['cat-file', '-t', `${base}:${item}`], root).trim();
    if (isDirectory(root, item) || baseType === 'tree') {
      const inside = changed.filter((file) => file.startsWith(`${item}/`));
      if (!inside.length) unknown.push(`${item}/ (в каталоге нет изменений)`);
      dirs.push(item);
      for (const file of inside) files.add(file);
      continue;
    }
    if (blobHash(root, item) === 'deleted' && baseType !== 'blob') {
      unknown.push(item);
      continue;
    }
    files.add(item);
  }
  if (unknown.length) throw new Error(`путь задачи не найден ни в дереве, ни в базисе: ${listPaths(unknown)}`);
  if (!files.size) throw new Error('список путей задачи пуст');
  if (files.size > SCOPE_CAP) throw new Error(`в scope задачи больше ${SCOPE_CAP} путей`);
  // Список только из нетронутых файлов отпечатывает «ничего» и пропустил бы любой непроверенный diff.
  const changedSet = new Set(changed);
  if (![...files].some((file) => changedSet.has(file))) {
    // После push базис по умолчанию равен HEAD — выход из тупика называет само сообщение.
    const hint = explicitBase ? '' : '. Diff задачи уже закоммичен и запушен — передай базис явно: --base <sha до коммита задачи>';
    throw new Error(`ни один путь задачи не отличается от базиса ${base.slice(0, 12)}: ${listPaths([...files].sort())}${hint}`);
  }
  // Явный базис выбирает сам вызывающий: от далёкого предка «отличается» почти любой файл, поэтому
  // здесь каждый путь списка обязан быть изменён относительно него — иначе это не базис задачи.
  const unchanged = explicitBase ? [...files].filter((file) => !changedSet.has(file)).sort() : [];
  if (unchanged.length) {
    throw new Error(`с явным базисом ${base.slice(0, 12)} каждый путь задачи должен от него отличаться; совпадают: ${listPaths(unchanged)}`);
  }
  const scoped = [...files].sort();
  const outside = uncommittedPaths(root).filter((file) => !files.has(file));
  // Незакоммиченный сосед файла задачи по каталогу — самый частый забытый в списке путь.
  const parents = new Set(scoped.map((file) => path.posix.dirname(file)).filter((dir) => dir !== '.'));
  const neighbours = outside.filter((file) => parents.has(path.posix.dirname(file)));
  return { ...fingerprintScope(root, base, scoped), dirs: dirs.sort(), outside, neighbours };
}

const SOURCE_FILE_PATTERN = /\.(?:[cm]?[jt]sx?)$/;
const IMPORT_SPECIFIER_PATTERN = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bjest\s*\.\s*(?:mock|doMock|requireActual|requireMock)\s*\(\s*)(['"])([^'"\n]+)\1/g;

/** `utils/links.web.ts`, `utils/links/index.ts` и `@/utils/links` — один модуль (как `moduleKey` в `scripts/related-jest-tests.js`). */
function moduleKey(file) {
  return file
    .replace(/\.(?:[cm]?[jt]sx?|json)$/, '')
    .replace(/\.(?:web|native|ios|android)$/, '')
    .replace(/\/index$/, '');
}

/**
 * Неполный список путей, который можно доказать механически (#3472): код из списка ссылается на
 * файл вне списка, которого нет в HEAD. Коммит по такому списку уносит в `main` импорт
 * несуществующего модуля, а стражи до push читают дерево, где файл лежит, и остаются зелёными.
 * Изменённый tracked-файл вне списка сюда не входит: это работа соседа, модуль в `main` есть.
 */
function missingImports(root, scoped, outside) {
  const outsideByKey = new Map(outside.map((file) => [moduleKey(file), file]));
  const missing = new Set();
  for (const file of scoped) {
    if (!SOURCE_FILE_PATTERN.test(file)) continue;
    let source;
    try {
      source = readFileSync(path.join(root, file), 'utf8');
    } catch {
      continue;
    }
    for (const match of source.matchAll(IMPORT_SPECIFIER_PATTERN)) {
      const specifier = match[2];
      const target = specifier.startsWith('@/')
        ? specifier.slice(2)
        : specifier.startsWith('.') ? path.posix.join(path.posix.dirname(file), specifier) : '';
      const hit = target ? outsideByKey.get(moduleKey(target)) : undefined;
      if (hit && !git(['cat-file', '-t', `HEAD:${hit}`], root).trim()) missing.add(`${file} → ${hit}`);
    }
  }
  return [...missing].sort();
}

function listPaths(paths, limit = 5) {
  const head = paths.slice(0, limit).join(', ');
  return paths.length > limit ? `${head} … (+${paths.length - limit})` : head;
}

function verdictPath(root, taskId) {
  return path.join(root, GATE_DIR_REL, `${taskId}.json`);
}

function readVerdict(root, taskId) {
  try {
    return JSON.parse(readFileSync(verdictPath(root, taskId), 'utf8'));
  } catch {
    return null;
  }
}

function ageHours(isoString) {
  const at = Date.parse(isoString || '');
  if (Number.isNaN(at)) return Infinity;
  return (Date.now() - at) / 3_600_000;
}

/**
 * Решение гейта по задаче: самый свежий вердикт среди рабочих деревьев репозитория (#3472).
 *
 * Отпечаток считается в дереве, где вердикт записан, поэтому `pass` чужого дерева с правкой после
 * ревью гейт не открывает. Свежесть — по `recorded_at`: поздний `changes_requested` перекрывает
 * ранний `pass` из другого дерева; при равенстве берётся дерево, из которого запущен хук.
 */
function evaluate(root, taskId) {
  const roots = gateRoots(root);
  const found = roots
    .map((tree) => ({ tree, verdict: readVerdict(tree, taskId) }))
    .filter((item) => item.verdict);
  if (!found.length) {
    const where = roots.length > 1 ? ` ни в одном из ${roots.length} рабочих деревьев репозитория` : '';
    return {
      ok: false,
      code: 'missing',
      detail: `вердикта код-ревью нет (${GATE_DIR_REL}/${taskId}.json отсутствует${where})`,
    };
  }
  const recordedAt = (item) => Date.parse(item.verdict.recorded_at || '') || 0;
  const latest = found.reduce((best, item) => (recordedAt(item) > recordedAt(best) ? item : best));
  let result = evaluateVerdict(latest.tree, latest.verdict);
  if (latest.tree === root) return result;
  // Чужое дерево доказывает только своё содержимое: забытый worktree со свежим `pass` не должен
  // открывать гейт для кода, который уходит из этого чекаута. Поэтому `pass` другого дерева
  // действует, лишь когда проверенное содержимое уже лежит в `origin/main`.
  const unpushed = result.ok ? unpushedScope(latest.tree, latest.verdict) : [];
  if (unpushed.length) {
    result = {
      ok: false,
      code: 'unpushed',
      detail: `проверенное содержимое не совпадает с origin/main (${listPaths(unpushed)}): закоммить и запушь diff задачи из того дерева, либо перенеси diff сюда и запиши вердикт здесь`,
      verdict: latest.verdict,
    };
  }
  return {
    ...result,
    tree: latest.tree,
    ...(result.detail ? { detail: `${result.detail}; вердикт взят из рабочего дерева ${latest.tree}` } : {}),
  };
}

/** Пути scope, чей проверенный blob не совпадает с `origin/main` (удалённый — не отсутствует в нём). */
function unpushedScope(root, verdict) {
  const paths = verdict.scope && typeof verdict.scope === 'object' ? Object.keys(verdict.scope).sort() : [];
  const origin = git(['rev-parse', '--verify', '--quiet', 'origin/main^{commit}'], root).trim();
  if (!origin || !paths.length) return ['origin/main'];
  const rows = git(['cat-file', '--batch-check=%(objectname)'], root, paths.map((file) => `${origin}:${file}\n`).join('')).split('\n');
  return paths.filter((file, index) => {
    const pushed = /^[0-9a-f]{40,64}$/.test(rows[index] || '') ? rows[index] : 'deleted';
    return pushed !== verdict.scope[file];
  });
}

/** Решение по одному вердикту в том дереве, где он записан. */
function evaluateVerdict(root, verdict) {
  if (verdict.verdict !== 'pass') {
    const findings = verdict.findings ?? '?';
    return {
      ok: false,
      code: 'changes_requested',
      detail: `последний вердикт — \`${verdict.verdict}\`, findings: ${findings}${verdict.note ? ` («${verdict.note}»)` : ''}`,
      verdict,
    };
  }
  const age = ageHours(verdict.recorded_at);
  const maxAge = maxAgeHours();
  if (age > maxAge) {
    return {
      ok: false,
      code: 'expired',
      detail: `вердикт \`pass\` устарел (${age.toFixed(1)} ч > ${maxAge} ч)`,
      verdict,
    };
  }
  const recordedBase = String(verdict.base || '');
  const base = recordedBase && git(['rev-parse', '--verify', '--quiet', `${recordedBase}^{commit}`], root).trim()
    ? recordedBase
    : resolveBase(root);
  // Вердикты до 18.10.2026 без карты `scope`: scope берётся по текущему diff'у с базисом (старый алгоритм).
  const legacy = !verdict.scope || typeof verdict.scope !== 'object';
  const scopePaths = legacy ? diffPaths(root, base).slice(0, SCOPE_CAP) : Object.keys(verdict.scope).sort();
  const { fingerprint: current, entries } = fingerprintScope(root, base, scopePaths);
  if (verdict.fingerprint !== current) {
    const changed = legacy ? [] : scopePaths.filter((file) => verdict.scope[file] !== entries[file]);
    return {
      ok: false,
      code: 'stale',
      detail: `код изменился после ревью (отпечаток diff'а не совпадает с проверенным${changed.length ? `: ${listPaths(changed)}` : ''})`,
      verdict,
      current,
    };
  }
  if (!legacy) {
    const scopeSet = new Set(scopePaths);
    const outside = uncommittedPaths(root).filter((file) => !scopeSet.has(file));
    if (verdict.scope_mode === SCOPE_MODE_PATHS) {
      // Scope по путям задачи (#3371): чужие незакоммиченные файлы общего дерева вердикт не
      // ломают. Ломает только новый файл в каталоге, который задача объявила своим.
      const dirs = Array.isArray(verdict.scope_dirs) ? verdict.scope_dirs : [];
      const extras = outside.filter((file) => dirs.some((dir) => file.startsWith(`${dir}/`)));
      if (extras.length) {
        return {
          ok: false,
          code: 'stale',
          detail: `после ревью в каталоге задачи появились незакоммиченные файлы вне проверенного scope: ${listPaths(extras)}`,
          verdict,
          current,
        };
      }
      return { ok: true, code: 'pass', verdict, current, outside: outside.filter((file) => !extras.includes(file)) };
    }
    if (outside.length) {
      return {
        ok: false,
        code: 'stale',
        detail: `после ревью в рабочем дереве появились незакоммиченные изменения вне проверенного scope: ${listPaths(outside)}. Если это файлы соседней сессии — перезапиши вердикт по путям задачи: \`record … --paths-file <список>\``,
        verdict,
        current,
      };
    }
  }
  return { ok: true, code: 'pass', verdict, current };
}

function denyReason(taskId, result) {
  const lines = [
    `Код-ревью гейт не пройден: задачу #${taskId} нельзя перевести в \`${GUARDED_STATUS}\`.`,
    `Причина: ${result.detail}.`,
    '',
    'Что сделать (по порядку):',
    `1. Проверь область карточки. Для back переход делает релизная сессия после push: тот же вызов с area=back и строкой «Backend master: <sha>» в description. Для frontend передай diff #${taskId} на независимое ревью по AGENTS.md §4.6: для малого diff — ${REVIEWER_AGENT}, иначе сначала review-auditor, затем ${REVIEWER_AGENT}.`,
    '2. Если вердикт `changes_requested` — сначала исправь findings (дубли, неоптимальный код, нарушения правил проекта), задача остаётся/возвращается в `in_progress`.',
    `3. После \`pass\` сдай diff: \`node scripts/release-queue.js submit <имя> --tasks ${taskId} --message "…"\`. Commit, push и перевод в \`${GUARDED_STATUS}\` делает релизная сессия (docs/RULES.md → «Delivery-owner handoff across sessions»); вердикт на запушенный код переносит её команда \`done\`.`,
  ];
  if (result.code === 'changes_requested' && Array.isArray(result.verdict?.blocking)) {
    lines.push('', 'Незакрытые findings:');
    for (const item of result.verdict.blocking.slice(0, 10)) lines.push(`- ${item}`);
  }
  return lines.join('\n');
}

/** Директива оркестратору после того, как задача реально оказалась в `review`. */
function autoReviewDirective(taskId, result) {
  if (result.ok) {
    return [
      `АВТО-ГЕЙТ БОРДА: задача #${taskId} в \`${REVIEW_STATUS}\`, и свежий вердикт \`pass\` агента \`${REVIEWER_AGENT}\` для текущего diff'а уже есть${result.tree ? ` (в рабочем дереве ${result.tree})` : ''}.`,
      '',
      `1. Если задачу вернули в \`${REVIEW_STATUS}\` не из-за кода (неполный Task Contract, описание не по правилу, замечание приёмки) — сначала закрой причину возврата.`,
      `2. Затем сдай diff в очередь релиза: \`node scripts/release-queue.js submit <имя> --tasks ${taskId} --message "…"\`. Задача остаётся в \`${REVIEW_STATUS}\`; commit, push и \`${GUARDED_STATUS}\` делает релизная сессия — повторное ревью того же diff'а не нужно.`,
    ].join('\n');
  }
  return [
    `АВТО-ГЕЙТ БОРДА: задача #${taskId} переведена в \`${REVIEW_STATUS}\`. Код-ревью на этом переходе запускается АВТОМАТИЧЕСКИ — не жди просьбы пользователя, не откладывай на конец сессии и не спрашивай разрешения (board pipeline, AGENTS.md §4).`,
    `Состояние гейта: ${result.code} — ${result.detail}.`,
    '',
    'Сделай это СЛЕДУЮЩИМ действием:',
    `1. Передай id #${taskId}, список путей задачи для \`record --paths-file\` и результаты проверок независимому ревьюеру. Примени AGENTS.md §4.6: малый diff проверяет ${REVIEWER_AGENT}; для остальных сначала review-auditor, после исправлений — ${REVIEWER_AGENT}.`,
    `2. Вердикт \`changes_requested\` → агент сам вернёт задачу в \`in_progress\` с findings. Почини их и снова поставь \`${REVIEW_STATUS}\` — ревью прогонится заново автоматически.`,
    `3. Вердикт \`pass\` → агент сам запишет вердикт и сдаст diff в очередь релиза (\`node scripts/release-queue.js submit\`). Задача остаётся в \`${REVIEW_STATUS}\`: commit, push и перевод в \`${GUARDED_STATUS}\` делает релизная сессия.`,
    `4. Задачу без своего diff'а (код уже закоммичен и задеплоен, чужой scope в дереве) не гоняй через агента: отметь это в тикете и закрывай по факту приёмки.`,
  ].join('\n');
}

/** Директива оркестратору после того, как задача реально оказалась в `testing`. */
function autoAcceptanceDirective(taskId, area) {
  const platformStep = area === 'front'
    ? 'Прочитай Platform impact и Done gate в Task Contract. Если требуется web, релизная сессия передаёт SHA пачки агенту frontend-deployer по docs/WORKFLOW_OPERATIONS.md §3.5 и сверяет выкаченную ревизию. Для native-only задачи выкат не нужен: сессия приёмки проверяет указанное устройство.'
    : `Проверь SHA сборки и сценарий ${area} на устройстве или эмуляторе, указанном в Task Contract.`;
  return [
    `Задача #${taskId} в testing. ${platformStep}`,
    `Приёмку ведёт отдельная сессия приёмки (docs/RULES.md → «Delivery-owner handoff across sessions»): она передаёт карточку и целевую среду агенту ${ACCEPTANCE_AGENT}. Запиши evidence по каждой затронутой платформе. При выполненном Done gate приёмщик закрывает карточку, при дефекте возвращает её в todo с комментарием «Возврат с приёмки».`,
    'EAS, публикация в стор и dev-стенд требуют явной команды для соответствующего этапа.',
  ].join('\n');
}

function emit(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function allow(systemMessage) {
  if (systemMessage) emit({ systemMessage, suppressOutput: true });
  process.exit(0);
}

/** PostToolUse: статус уже изменён — сообщаем оркестратору, что делать дальше. */
function runPostHook(input, toolInput, taskId) {
  const card = decodeBoardResponse(input.tool_response);
  if (isBoardError(card)) allow();

  const status = toolInput.status;
  let context;
  // The board returns the updated card. A receipt without identity or area cannot authorize a release.
  if (card?.id !== taskId || card?.status !== status || !['front', 'back', 'android', 'ios'].includes(card?.area)) {
    context = `Прочитай карточку #${taskId} через metravel_task_get. Сверь фактический статус, область и Task Contract перед выбором ревью или приёмки. Для back используй backend-change-workflow, для frontend — docs/TASK_BOARD_MCP.md.`;
  } else if (card.area === 'back') {
    context = `Задача #${taskId} (back) в ${status}. До push её ведёт сессия задачи, push и testing — релизная сессия, приёмку — сессия приёмки. Следуй backend-change-workflow и docs/TASK_BOARD_WORKFLOW.md репозитория metravel-backend для ревью, ревизии и приёмки.`;
  } else if (status === REVIEW_STATUS) {
    context = autoReviewDirective(taskId, evaluate(repoRoot(), taskId));
  } else {
    context = autoAcceptanceDirective(taskId, card.area);
  }
  emit({
    systemMessage: `review-gate: следующий шаг для задачи #${taskId} в ${status}`,
    hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: context },
  });
  process.exit(0);
}

/** Хвост systemMessage: из какого дерева взят вердикт и каким базисом записан — по коду ответа этого не видно. */
function verdictOrigin(result) {
  const parts = [];
  if (result.tree) parts.push(`вердикт из рабочего дерева ${result.tree}`);
  if (result.verdict?.base_explicit) {
    parts.push(`явный базис ${String(result.verdict.base || '').slice(0, 12)}, base_distance=${result.verdict.base_distance ?? '?'}`);
  }
  return parts.length ? `; ${parts.join('; ')}` : '';
}

function deny(systemMessage, reason) {
  emit({
    systemMessage,
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  });
  process.exit(0);
}

/** Отказ при внутренней ошибке: что случилось и как выйти, не обходя ревью. */
function crashReason(taskId, error) {
  return [
    `Код-ревью гейт не смог проверить переход: задачу #${taskId} нельзя перевести в \`${GUARDED_STATUS}\`, пока проверка не выполнена.`,
    `Причина: внутренняя ошибка хука — ${error?.message || error}.`,
    '',
    'Что сделать (по порядку):',
    `1. Повтори проверку напрямую: \`node .claude/hooks/review-gate.mjs show --task ${taskId}\` — она печатает ту же ошибку.`,
    `2. Устрани причину и повтори перевод: неверная переменная окружения — исправь её; повреждённый файл вердикта \`${GATE_DIR_REL}/${taskId}.json\` — перезапиши его (\`record … --paths-file <список>\`).`,
    '3. Ошибка в самом хуке, а ревью пройдено — аварийный обход `REVIEW_GATE_BYPASS=1` только по явной просьбе пользователя и с пометкой в `description`; поломку хука заведи карточкой.',
  ].join('\n');
}

/** PreToolUse: держим `testing` закрытым, пока нет свежего вердикта `pass`. */
function runPreHook(taskId) {
  if (process.env.REVIEW_GATE_BYPASS === '1') {
    allow(`review-gate: обход по REVIEW_GATE_BYPASS=1 (задача #${taskId} уходит в ${GUARDED_STATUS} без вердикта ревью)`);
  }

  let result;
  try {
    result = evaluate(repoRoot(), taskId);
  } catch (error) {
    // Непроверенный переход — не пройденный: сломанный гейт закрыт, выход назван в отказе.
    deny(
      `review-gate: хук упал (${error?.message || error}); переход #${taskId} → ${GUARDED_STATUS} заблокирован до проверки`,
      crashReason(taskId, error),
    );
  }

  if (result.ok) {
    allow(`review-gate: код-ревью #${taskId} пройдено (${REVIEWER_AGENT}), переход в ${GUARDED_STATUS} разрешён${verdictOrigin(result)}`);
  }

  deny(
    `review-gate: переход #${taskId} → ${GUARDED_STATUS} заблокирован (${result.code}); нужен вердикт агента ${REVIEWER_AGENT}${verdictOrigin(result)}`,
    denyReason(taskId, result),
  );
}

/**
 * Backend-карточку в `testing` ставит релизная сессия, когда названные ею коммиты уже в master.
 * Область берётся с борда, а не из вызова: иначе frontend-карточка обошла бы свой вердикт.
 * Хук сверяет только это: ревью подтверждает backend-очередь, связь коммита с карточкой — приёмка.
 * Строка, которую не удалось разобрать, — отказ, а не пропуск. Коммиты сверяются без сети: push обновляет
 * `origin/master` в общем репозитории backend; после push с другой машины нужен `git fetch`.
 */
async function runBackendPreHook(taskId, description) {
  if (process.env.REVIEW_GATE_BYPASS === '1') {
    allow(`review-gate: обход по REVIEW_GATE_BYPASS=1 (backend-карточка #${taskId} уходит в ${GUARDED_STATUS} без проверки)`);
  }
  const mainRoot = path.dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir'], repoRoot()).trim());
  const backend = path.resolve(mainRoot, '../metravel-backend');
  const named = [...String(description || '').matchAll(/^Backend master:(.*)$/gm)].map((match) => match[1].trim());
  const missing = named.filter((sha) => !/^[0-9a-f]{9,40}$/.test(sha) || !git(['for-each-ref', '--contains', sha, 'refs/remotes/origin/master'], backend).trim());
  if (!named.length || missing.length) {
    deny(
      `review-gate: переход backend-карточки #${taskId} → ${GUARDED_STATUS} заблокирован`,
      `${missing.length ? `Нет в origin/master репозитория ${backend}: ${missing.map((sha) => `«${sha}»`).join(', ')}. Нужен только sha запушенного коммита (take меняет sha из передачи); после push с другой машины — git fetch.` : 'В description нет строки «Backend master: <sha>».'} Backend-карточку переводит в testing релизная сессия после push: area=back и description с такой строкой на каждый коммит. Ревью и сдача — backend-change-workflow, scripts/release_queue.py submit.`,
    );
  }
  const card = await fetchBoardTask(taskId, [repoRoot(), mainRoot]);
  if (card?.area !== 'back') {
    deny(
      `review-gate: переход #${taskId} → ${GUARDED_STATUS} с area=back заблокирован`,
      card
        ? `На борде у карточки #${taskId} область ${card.area || 'не указана'}, а не back. Frontend-карточке нужен вердикт ревью: повтори вызов без area.`
        : `Карточку #${taskId} не удалось прочитать с борда, область не проверена. Проверь сеть и .secrets/metravel-task-board.env и повтори вызов.`,
    );
  }
  allow(`review-gate: коммиты backend-карточки #${taskId} в origin/master (${named.join(', ')})`);
}

/** Общий вход хука: один скрипт обслуживает и PreToolUse, и PostToolUse. */
async function runHook() {
  let raw = '';
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    allow();
  }

  let input;
  try {
    input = JSON.parse(raw || '{}');
  } catch {
    // Без разобранного входа не узнать, переход ли это в `testing`: отказ остановил бы любой вызов борда.
    allow('review-gate: вход хука не разобран (не JSON); переход НЕ проверен');
  }

  if (boardToolName(input.tool_name) !== TARGET_TOOL) allow();

  const toolInput = input.tool_input || {};
  const status = toolInput.status;
  if (status !== REVIEW_STATUS && status !== GUARDED_STATUS) allow();

  const taskId = toolInput.task_id;
  if (!Number.isSafeInteger(taskId) || taskId <= 0) allow();

  if (input.hook_event_name === 'PostToolUse') runPostHook(input, toolInput, taskId);

  // PreToolUse стережёт только вход в `testing`; переход в `review` не блокируется никогда.
  if (status !== GUARDED_STATUS) allow();
  if (toolInput.area === 'back') await runBackendPreHook(taskId, toolInput.description);
  runPreHook(taskId);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key.slice(2)] = true;
      continue;
    }
    out[key.slice(2)] = next;
    i += 1;
    // `--paths a b c` (например, `--paths $(cat список)`) — все значения до следующего флага.
    if (key === '--paths') {
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        out.paths += `,${argv[i + 1]}`;
        i += 1;
      }
    }
  }
  return out;
}

function runRecord(argv) {
  const args = parseArgs(argv);
  const taskId = Number(args.task);
  const verdict = String(args.verdict || '');
  if (!taskId || !['pass', 'changes_requested'].includes(verdict)) {
    process.stderr.write('usage: review-gate.mjs record --task <id> --verdict pass|changes_requested [--paths a,b | --paths-file <file>] [--base <rev>] [--findings N] [--note "..."] [--blocking "a;b"] [--reviewer name]\n');
    process.exit(2);
  }
  // Флаг без значения — ошибка вызова, а не тихий откат к отпечатку по всему дереву.
  for (const flag of ['paths', 'paths-file', 'base']) {
    if (args[flag] === true) throw new Error(`--${flag} требует значение`);
  }

  const root = repoRoot();
  const byPaths = args.paths !== undefined || args['paths-file'] !== undefined;
  // По всему дереву явный базис затянул бы в scope чужие коммиты между ним и HEAD.
  if (args.base !== undefined && !byPaths) throw new Error('--base работает только со списком путей задачи (--paths / --paths-file)');
  const explicitBase = args.base === undefined ? null : resolveExplicitBase(root, String(args.base));
  const base = explicitBase || resolveBase(root);
  const taskScope = byPaths ? recordTaskScope(root, base, readTaskPaths(root, args), Boolean(explicitBase)) : null;
  // `pass` по списку, из которого выпал новый модуль задачи, закрепил бы сломанный коммит.
  const missing = taskScope && verdict === 'pass' ? missingImports(root, Object.keys(taskScope.entries), taskScope.outside) : [];
  if (missing.length) {
    throw new Error(`список путей неполон: код задачи ссылается на новые файлы, которых нет ни в списке, ни в HEAD (${missing.length}): ${listPaths(missing)}. Коммит по такому списку сломает main — допиши файлы в список (чужой файл: задача от него зависит и раньше него в main не уйдёт)`);
  }
  // Сколько коммитов между явным базисом и HEAD: далёкий предок виден в записи, а не только в sha.
  const baseDistance = explicitBase ? Number(git(['rev-list', '--count', `${explicitBase}..HEAD`], root).trim() || 0) : null;
  const { fingerprint, entries: scope } = taskScope || recordScope(root, base);
  const payload = {
    task_id: taskId,
    verdict,
    reviewer: String(args.reviewer || REVIEWER_AGENT),
    findings: args.findings === undefined ? (verdict === 'pass' ? 0 : null) : Number(args.findings),
    note: args.note ? String(args.note) : '',
    blocking: args.blocking ? String(args.blocking).split(';').map((s) => s.trim()).filter(Boolean) : [],
    base,
    // Базис назван в `record --base`, а не выведен из `origin/main` (перезапись после merge/rebase/push).
    ...(explicitBase ? { base_explicit: true, base_distance: baseDistance } : {}),
    // Вердикты без `scope_mode` записаны до #3371 и проверяются по всему дереву.
    ...(taskScope ? { scope_mode: SCOPE_MODE_PATHS, scope_dirs: taskScope.dirs } : {}),
    scope,
    fingerprint,
    recorded_at: new Date().toISOString(),
  };

  mkdirSync(path.join(root, GATE_DIR_REL), { recursive: true });
  writeFileSync(verdictPath(root, taskId), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  if (taskScope?.neighbours.length) {
    process.stderr.write(`review-gate: ВНИМАНИЕ — рядом с файлами задачи есть незакоммиченные пути вне scope (${taskScope.neighbours.length}): ${listPaths(taskScope.neighbours)}. Если они из задачи — допиши их в список и перезапиши вердикт; чужие оставь.\n`);
  }
  process.stdout.write(`${JSON.stringify({ recorded: verdictPath(root, taskId), verdict: payload.verdict, base: payload.base, ...(explicitBase ? { base_explicit: true, base_distance: baseDistance } : {}), scope_mode: taskScope ? SCOPE_MODE_PATHS : 'tree', paths: Object.keys(scope).length, ...(taskScope ? { outside_scope: taskScope.outside } : {}), fingerprint: payload.fingerprint })}\n`);
}

function runShow(argv) {
  const args = parseArgs(argv);
  const taskId = Number(args.task);
  if (!taskId) {
    process.stderr.write('usage: review-gate.mjs show --task <id>\n');
    process.exit(2);
  }
  const root = repoRoot();
  const result = evaluate(root, taskId);
  process.stdout.write(`${JSON.stringify({ task_id: taskId, gate: result.ok ? 'open' : 'closed', code: result.code, detail: result.detail || null, ...(result.tree ? { verdict_tree: result.tree } : {}), ...(result.outside ? { outside_scope: result.outside } : {}), verdict: result.verdict || null }, null, 2)}\n`);
  process.exit(result.ok ? 0 : 1);
}

const [mode, ...rest] = process.argv.slice(2);
try {
  if (mode === 'record') runRecord(rest);
  else if (mode === 'show' || mode === 'check') runShow(rest);
  else await runHook();
} catch (error) {
  // Сюда доходят ошибки вне проверки перехода в `testing` (PostToolUse, разбор входа): блокировать
  // там нечего, поэтому вызов пропускается с громким сообщением. Ошибку самой проверки перехода
  // ловит `runPreHook` и отвечает отказом.
  if (mode === 'record' || mode === 'show' || mode === 'check') {
    process.stderr.write(`review-gate error: ${error?.message || error}\n`);
    process.exit(2);
  }
  emit({ systemMessage: `review-gate: хук упал (${error?.message || error}); переход НЕ проверен` });
  process.exit(0);
}
