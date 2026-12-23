import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, removeDir, runCli, runNodeCli, startStubServer } from './cli-test-utils';

/**
 * Отпечаток гейта `review → testing` (`.claude/hooks/review-gate.mjs`).
 *
 * Контракт: вердикт `pass` переживает всё, что обязано случиться между ревью и `testing`
 * (`git add` → `commit` → `push origin main`, `git pull --ff-only` чужих коммитов), и ломается
 * от любой правки проверенного содержимого или нового незакоммиченного файла вне scope.
 *
 * Заведён после #2456 (18.10.2026): HEAD отстал от `origin/main` на два чужих коммита, базис
 * вердикта закрепился как `origin/main`, в отпечаток попали «обратные» чужие правки, и
 * последующий `git pull --ff-only` отбил `testing` как «код изменился после ревью» без единой
 * правки задачи. Хук гоняется как процесс на временном git-репо с bare-origin.
 */

const HOOK = path.join(process.cwd(), '.claude/hooks/review-gate.mjs');
const TASK_ID = 2456;

let sandbox: string;
let work: string;
let peer: string;

const git = (cwd: string, ...args: string[]): string => {
  const result = runCli('git', args, {
    cwd,
    timeoutMs: 10000,
    env: {
      GIT_AUTHOR_NAME: 'gate-test',
      GIT_AUTHOR_EMAIL: 'gate@test.local',
      GIT_COMMITTER_NAME: 'gate-test',
      GIT_COMMITTER_EMAIL: 'gate@test.local',
    },
  });
  if (result.status !== 0) throw new Error(`Fixture git ${args[0]} failed (${result.status}): ${result.stderr}`);
  return result.stdout;
};

const write = (root: string, rel: string, content: string) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

type Verdict = {
  base: string;
  base_explicit?: boolean;
  scope: Record<string, string>;
  scope_mode?: string;
  scope_dirs?: string[];
  fingerprint: string;
  verdict: string;
};

const record = (): Verdict => {
  const result = runNodeCli(
    [HOOK, 'record', '--task', String(TASK_ID), '--verdict', 'pass', '--findings', '0'],
    { CLAUDE_PROJECT_DIR: work },
  );
  expect(result.status).toBe(0);
  return JSON.parse(fs.readFileSync(path.join(work, '.codex-temp/review-gate', `${TASK_ID}.json`), 'utf8'));
};

const verdictFile = (): string => path.join(work, '.codex-temp/review-gate', `${TASK_ID}.json`);

/** `record` с путями задачи (#3371); `verdict` — записанный файл, `null`, если запись отклонена. */
const recordWith = (
  ...extra: string[]
): { status: number; stderr: string; output: Record<string, unknown> | null; verdict: Verdict | null } => {
  const result = runNodeCli(
    [HOOK, 'record', '--task', String(TASK_ID), '--verdict', 'pass', '--findings', '0', ...extra],
    { CLAUDE_PROJECT_DIR: work },
  );
  return {
    status: result.status,
    stderr: result.stderr,
    output: result.status === 0 ? JSON.parse(result.stdout) : null,
    verdict: fs.existsSync(verdictFile()) ? JSON.parse(fs.readFileSync(verdictFile(), 'utf8')) : null,
  };
};

const show = (): { status: number; code: string; detail: string | null; outside?: string[] } => {
  const result = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work });
  const parsed = JSON.parse(result.stdout);
  return { status: result.status, code: parsed.code, detail: parsed.detail, outside: parsed.outside_scope };
};

const UPDATE_TOOL = 'mcp__metravel-task-board__metravel_task_update';

/** Ответ хука на вызов борда; `decision` — `allow`, если хук перехода не запретил. */
const runHook = (
  input: string,
  root: string = work,
  env: Record<string, string> = {},
): { decision: string; reason: string; message: string; context: string } => {
  const result = runNodeCli([HOOK], { CLAUDE_PROJECT_DIR: root, REVIEW_GATE_BYPASS: '0', ...env }, { input });
  expect(result.status).toBe(0);
  const output = result.stdout.trim() ? JSON.parse(result.stdout) : {};
  return {
    decision: output.hookSpecificOutput?.permissionDecision ?? 'allow',
    reason: output.hookSpecificOutput?.permissionDecisionReason ?? '',
    message: output.systemMessage ?? '',
    context: output.hookSpecificOutput?.additionalContext ?? '',
  };
};

/** PreToolUse на `status=testing` — так харнесс вызывает хук из чекаута, где открыта сессия. */
const preHook = (root: string = work, env: Record<string, string> = {}) =>
  runHook(
    JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: UPDATE_TOOL, tool_input: { task_id: TASK_ID, status: 'testing' } }),
    root,
    env,
  );

const verdictFileIn = (root: string): string => path.join(root, '.codex-temp/review-gate', `${TASK_ID}.json`);

/** `recorded_at` в отпечаток не входит: тест двигает его, чтобы задать возраст и порядок вердиктов. */
const setRecordedAt = (root: string, hoursAgo: number): void => {
  const verdict = JSON.parse(fs.readFileSync(verdictFileIn(root), 'utf8'));
  verdict.recorded_at = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  fs.writeFileSync(verdictFileIn(root), `${JSON.stringify(verdict, null, 2)}\n`);
};

const expectOpen = (): void => {
  const state = show();
  expect(state).toMatchObject({ status: 0, code: 'pass' });
};

const expectStale = (detailPart: string): void => {
  const state = show();
  expect(state.status).toBe(1);
  expect(state.code).toBe('stale');
  expect(state.detail).toContain(detailPart);
};

/** Чужой коммит в `origin/main` из соседнего клона — HEAD рабочего чекаута отстаёт. */
const pushUpstreamChange = (): void => {
  fs.appendFileSync(path.join(peer, 'docs/other.md'), 'upstream edit\n');
  git(peer, 'commit', '-qam', 'docs: upstream edit from another session');
  git(peer, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
};

beforeEach(() => {
  sandbox = makeTempDir('metravel-review-gate-');
  const origin = path.join(sandbox, 'origin.git');
  work = path.join(sandbox, 'work');
  peer = path.join(sandbox, 'peer');

  // The cloned peer must follow main regardless of the machine's init.defaultBranch.
  git(sandbox, 'init', '-q', '--bare', '-b', 'main', origin);
  git(sandbox, 'init', '-q', '-b', 'main', work);
  write(work, '.gitignore', '.codex-temp*\n');
  write(work, 'package.json', '{ "name": "fixture" }\n');
  write(work, 'docs/other.md', 'other\n');
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'base');
  git(work, 'remote', 'add', 'origin', origin);
  git(work, 'push', '-q', 'origin', 'main');
  git(sandbox, 'clone', '-q', origin, peer);
});

afterEach(() => {
  removeDir(sandbox);
});

/** Типичная задача: правка tracked-файла плюс новые untracked-файлы в новых каталогах. */
const makeTaskChanges = (): void => {
  fs.appendFileSync(path.join(work, 'package.json'), '// task\n');
  write(work, 'scripts/ai-assist/app.ts', 'export const app = 1;\n');
  write(work, '__tests__/scripts/ai-assist/app.test.ts', 'test("x", () => {});\n');
};

describe('review-gate fingerprint', () => {
  it('records untracked files in scope and survives git add → commit → push of the same content', () => {
    makeTaskChanges();
    const verdict = record();

    expect(Object.keys(verdict.scope).sort()).toEqual([
      '__tests__/scripts/ai-assist/app.test.ts',
      'package.json',
      'scripts/ai-assist/app.ts',
    ]);
    expect(verdict.base).toBe(git(work, 'rev-parse', 'HEAD').trim());
    expectOpen();

    git(work, 'add', 'package.json', 'scripts/ai-assist', '__tests__/scripts/ai-assist');
    expectOpen();
    git(work, 'commit', '-qm', 'feat: task (#2456)');
    expectOpen();
    git(work, 'push', '-q', 'origin', 'main');
    expectOpen();

    const after = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work });
    expect(JSON.parse(after.stdout).verdict.fingerprint).toBe(verdict.fingerprint);
  });

  it('survives git pull --ff-only of unrelated upstream commits when HEAD was behind at record time (#2456)', () => {
    pushUpstreamChange();
    makeTaskChanges();
    const verdict = record();

    // Базис — merge-base, то есть отставший HEAD, а не origin/main с чужой правкой docs/other.md.
    expect(verdict.base).toBe(git(work, 'rev-parse', 'HEAD').trim());
    expect(verdict.scope).not.toHaveProperty('docs/other.md');

    git(work, 'pull', '-q', '--ff-only', 'origin', 'main');
    expectOpen();

    git(work, 'add', 'package.json', 'scripts/ai-assist', '__tests__/scripts/ai-assist');
    git(work, 'commit', '-qm', 'feat: task (#2456)');
    git(work, 'push', '-q', 'origin', 'main');
    expectOpen();
  });

  it('goes stale when reviewed content changes after the verdict, before or after commit', () => {
    makeTaskChanges();
    record();

    fs.appendFileSync(path.join(work, 'scripts/ai-assist/app.ts'), 'export const late = 2;\n');
    expectStale('scripts/ai-assist/app.ts');

    git(work, 'add', 'package.json', 'scripts/ai-assist', '__tests__/scripts/ai-assist');
    git(work, 'commit', '-qm', 'feat: task with late edit (#2456)');
    expectStale('scripts/ai-assist/app.ts');
  });

  it('goes stale when a reviewed file is deleted or reverted after the verdict', () => {
    makeTaskChanges();
    record();

    fs.rmSync(path.join(work, '__tests__/scripts/ai-assist/app.test.ts'));
    expectStale('__tests__/scripts/ai-assist/app.test.ts');

    write(work, '__tests__/scripts/ai-assist/app.test.ts', 'test("x", () => {});\n');
    expectOpen();

    git(work, 'checkout', '-q', '--', 'package.json');
    expectStale('package.json');
  });

  it('goes stale on a new uncommitted file outside the reviewed scope', () => {
    makeTaskChanges();
    record();

    write(work, 'scripts/ai-assist/extra.ts', 'export const extra = 1;\n');
    expectStale('scripts/ai-assist/extra.ts');

    fs.rmSync(path.join(work, 'scripts/ai-assist/extra.ts'));
    expectOpen();

    fs.appendFileSync(path.join(work, 'docs/other.md'), 'uncommitted edit outside scope\n');
    expectStale('docs/other.md');
  });

  it('keeps evaluating pre-scope verdicts by the current diff against the recorded base', () => {
    makeTaskChanges();
    const verdict = record();
    const file = path.join(work, '.codex-temp/review-gate', `${TASK_ID}.json`);
    const legacy = { ...verdict } as Partial<Verdict>;
    delete legacy.scope;
    fs.writeFileSync(file, `${JSON.stringify(legacy, null, 2)}\n`);

    expectOpen();
    fs.appendFileSync(path.join(work, 'scripts/ai-assist/app.ts'), 'export const late = 2;\n');
    expectStale('отпечаток');
  });
});

/**
 * Scope по путям задачи (#3371, REVIEW-GATE-FINGERPRINT-FOREIGN-WORKTREE-001).
 *
 * Общий чекаут ведут несколько сессий. Отпечаток по всему дереву дважды блокировал перевод в
 * `testing` закоммиченного и запушенного поезда из-за незакоммиченных файлов соседней сессии
 * (#3351), а 21.11.2026 три записи вердикта подряд забрали в scope чужие untracked
 * `openspec/changes/*` и правку `docs/features/quest-qr-print-kit.md`.
 */
const TASK_PATHS = ['package.json', 'scripts/ai-assist/app.ts', '__tests__/scripts/ai-assist/app.test.ts'];

/** Соседняя сессия в том же дереве: правка tracked-файла и новый untracked-каталог. */
const makeForeignChanges = (): void => {
  fs.appendFileSync(path.join(work, 'docs/other.md'), 'foreign uncommitted edit\n');
  write(work, 'openspec/changes/foreign-change/proposal.md', '# foreign\n');
};

describe('review-gate fingerprint by task paths (#3371)', () => {
  it('keeps foreign uncommitted paths out of the scope and out of the verdict', () => {
    makeTaskChanges();
    makeForeignChanges();
    const { status, output, verdict } = recordWith('--paths', TASK_PATHS.join(','));

    expect(status).toBe(0);
    expect(verdict?.scope_mode).toBe('paths');
    expect(Object.keys(verdict?.scope ?? {}).sort()).toEqual([...TASK_PATHS].sort());
    // Чужое не спрятано: запись называет, что осталось за scope.
    expect(output).toMatchObject({ scope_mode: 'paths', paths: 3 });
    expect(output?.outside_scope).toEqual(['docs/other.md', 'openspec/changes/foreign-change/proposal.md']);
    expectOpen();

    // Сосед продолжает работать после ревью: новый файл и новая правка вердикт не ломают.
    write(work, 'openspec/changes/foreign-change/tasks.md', '- [ ] later\n');
    fs.appendFileSync(path.join(work, 'docs/other.md'), 'second foreign edit\n');
    write(work, 'scripts/foreign-tool.js', 'module.exports = 1;\n');
    const state = show();
    expect(state).toMatchObject({ status: 0, code: 'pass' });
    expect(state.outside).toEqual([
      'docs/other.md',
      'openspec/changes/foreign-change/proposal.md',
      'openspec/changes/foreign-change/tasks.md',
      'scripts/foreign-tool.js',
    ]);
  });

  it('warns about an uncommitted neighbour of a task file left out of the list', () => {
    makeTaskChanges();
    makeForeignChanges();
    write(work, 'scripts/ai-assist/forgotten.ts', 'export const forgotten = 1;\n');
    const { status, stderr } = recordWith('--paths', TASK_PATHS.join(','));

    expect(status).toBe(0);
    expect(stderr).toContain('scripts/ai-assist/forgotten.ts');
    // Корень и чужой каталог соседями не считаются.
    expect(stderr).not.toContain('docs/other.md');
    expect(stderr).not.toContain('openspec/');
  });

  it('goes stale when a task file changes after the verdict, foreign files or not', () => {
    makeTaskChanges();
    makeForeignChanges();
    recordWith('--paths', TASK_PATHS.join(','));

    fs.appendFileSync(path.join(work, 'scripts/ai-assist/app.ts'), 'export const late = 2;\n');
    expectStale('scripts/ai-assist/app.ts');
  });

  it('survives git add → commit → push of the task paths while foreign files stay uncommitted', () => {
    makeTaskChanges();
    makeForeignChanges();
    const { verdict } = recordWith('--paths', TASK_PATHS.join(','));

    git(work, 'add', ...TASK_PATHS);
    git(work, 'commit', '-qm', 'feat: task (#2456)');
    git(work, 'push', '-q', 'origin', 'main');
    expectOpen();
    expect(git(work, 'status', '--porcelain')).toContain('docs/other.md');

    const after = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work });
    expect(JSON.parse(after.stdout).verdict.fingerprint).toBe(verdict?.fingerprint);
  });

  it('reads the same list from --paths-file, several --paths values and a comma list', () => {
    makeTaskChanges();
    makeForeignChanges();
    const byList = recordWith('--paths', TASK_PATHS.join(',')).verdict;

    write(work, '.codex-temp/paths.txt', ['# пути задачи', '', ...TASK_PATHS.map((file) => `./${file}`), ''].join('\n'));
    const byFile = recordWith('--paths-file', '.codex-temp/paths.txt').verdict;
    const byValues = recordWith('--paths', ...TASK_PATHS, '--note', 'checked').verdict;

    expect(byFile?.scope).toEqual(byList?.scope);
    expect(byFile?.fingerprint).toBe(byList?.fingerprint);
    expect(byValues?.fingerprint).toBe(byList?.fingerprint);
  });

  it('expands a task directory and goes stale on a new file inside it, not outside it', () => {
    makeTaskChanges();
    makeForeignChanges();
    const { verdict } = recordWith('--paths', 'package.json,scripts/ai-assist/,__tests__/scripts/ai-assist');

    expect(Object.keys(verdict?.scope ?? {}).sort()).toEqual([...TASK_PATHS].sort());
    expect(verdict?.scope_dirs).toEqual(['__tests__/scripts/ai-assist', 'scripts/ai-assist']);
    expectOpen();

    // Соседний каталог с тем же префиксом имени — не каталог задачи.
    write(work, 'scripts/ai-assist-eval/other.ts', 'export const other = 1;\n');
    expectOpen();

    write(work, 'scripts/ai-assist/extra.ts', 'export const extra = 1;\n');
    expectStale('scripts/ai-assist/extra.ts');
  });

  it('tracks a file the task deletes', () => {
    fs.rmSync(path.join(work, 'docs/other.md'));
    const { status, verdict } = recordWith('--paths', 'docs/other.md');

    expect(status).toBe(0);
    expect(verdict?.scope).toEqual({ 'docs/other.md': 'deleted' });
    expectOpen();

    write(work, 'docs/other.md', 'other\n');
    expectStale('docs/other.md');
  });

  it('refuses a list that would fingerprint nothing or something outside the repository', () => {
    makeTaskChanges();

    const typo = recordWith('--paths', 'scripts/ai-assist/app.tsx');
    expect(typo.status).toBe(2);
    expect(typo.stderr).toContain('путь задачи не найден');
    expect(typo.stderr).toContain('scripts/ai-assist/app.tsx');

    const outside = recordWith('--paths', '../peer/package.json');
    expect(outside.status).toBe(2);
    expect(outside.stderr).toContain('вне репозитория');

    const untouchedDir = recordWith('--paths', 'docs');
    expect(untouchedDir.status).toBe(2);
    expect(untouchedDir.stderr).toContain('в каталоге нет изменений');

    // Существующий, но нетронутый файл отпечатал бы «ничего» и пропустил непроверенный diff.
    const untouchedFile = recordWith('--paths', 'docs/other.md');
    expect(untouchedFile.status).toBe(2);
    expect(untouchedFile.stderr).toContain('ни один путь задачи не отличается от базиса');

    // Флаг без значения не откатывается молча к отпечатку по всему дереву.
    const bare = recordWith('--paths');
    expect(bare.status).toBe(2);
    expect(bare.stderr).toContain('--paths требует значение');
    const bareFile = recordWith('--paths-file', '--note', 'x');
    expect(bareFile.status).toBe(2);

    expect(fs.existsSync(verdictFile())).toBe(false);
  });

  it('refuses a pass whose listed code imports a new file left out of the list (#3472)', () => {
    // Общий модуль уже в main; сосед правит его в том же дереве.
    write(work, 'scripts/shared.ts', 'export const shared = 1;\n');
    git(work, 'add', 'scripts/shared.ts');
    git(work, 'commit', '-qm', 'chore: shared module');
    git(work, 'push', '-q', 'origin', 'main');
    makeTaskChanges();
    write(
      work,
      'scripts/ai-assist/app.ts',
      [
        "import { helper } from './helper';",
        "import { alias } from '@/scripts/ai-assist/alias';",
        "import { shared } from '../shared';",
        'export const app = [helper, alias, shared];',
        '',
      ].join('\n'),
    );
    write(work, 'scripts/ai-assist/helper.ts', 'export const helper = 1;\n');
    write(work, 'scripts/ai-assist/alias/index.ts', 'export const alias = 1;\n');
    fs.appendFileSync(path.join(work, 'scripts/shared.ts'), '// foreign uncommitted edit\n');

    // Коммит по такому списку унёс бы в main импорт двух несуществующих модулей.
    const incomplete = recordWith('--paths', TASK_PATHS.join(','));
    expect(incomplete.status).toBe(2);
    expect(incomplete.stderr).toContain('список путей неполон');
    expect(incomplete.stderr).toContain('scripts/ai-assist/app.ts → scripts/ai-assist/helper.ts');
    expect(incomplete.stderr).toContain('scripts/ai-assist/app.ts → scripts/ai-assist/alias/index.ts');
    // Изменённый соседом модуль в main есть: зависимость от него список неполным не делает.
    expect(incomplete.stderr).not.toContain('scripts/shared.ts');
    expect(fs.existsSync(verdictFile())).toBe(false);

    // Возврат на доработку по тому же списку записывается: он ничего не открывает.
    expect(recordWith('--paths', TASK_PATHS.join(','), '--verdict', 'changes_requested').status).toBe(0);

    const complete = recordWith(
      '--paths',
      [...TASK_PATHS, 'scripts/ai-assist/helper.ts', 'scripts/ai-assist/alias/index.ts'].join(','),
    );
    expect(complete.status).toBe(0);
    expectOpen();
  });

  it('keeps a record without --paths on the whole-tree scope, as before', () => {
    makeTaskChanges();
    makeForeignChanges();
    const verdict = record();

    expect(verdict.scope_mode).toBeUndefined();
    expect(verdict.scope_dirs).toBeUndefined();
    expect(Object.keys(verdict.scope).sort()).toEqual(
      [...TASK_PATHS, 'docs/other.md', 'openspec/changes/foreign-change/proposal.md'].sort(),
    );
    expectOpen();

    write(work, 'openspec/changes/foreign-change/tasks.md', '- [ ] later\n');
    expectStale('openspec/changes/foreign-change/tasks.md');
    // Отказ подсказывает выход: тот же вердикт, но по путям задачи.
    expect(show().detail).toContain('--paths-file');
  });

  it('the Codex CLI records the same path-scoped verdict that the canonical hook verifies', () => {
    makeTaskChanges();
    makeForeignChanges();
    const alias = path.join(process.cwd(), '.codex/hooks/review-gate.mjs');
    const env = { CLAUDE_PROJECT_DIR: work };
    const result = runNodeCli([alias, 'record', '--task', String(TASK_ID), '--verdict', 'pass', '--paths', TASK_PATHS.join(',')], env);
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      scope_mode: 'paths', outside_scope: expect.arrayContaining(['docs/other.md']),
    });
    fs.appendFileSync(path.join(work, 'docs/other.md'), 'foreign edit after review\n');
    expectOpen();
    fs.appendFileSync(path.join(work, TASK_PATHS[0]), 'changed after review\n');
    expectStale(TASK_PATHS[0]);
    const check = runNodeCli([alias, 'show', '--task', String(TASK_ID)], env);
    expect(check.status).toBe(1);
    expect(JSON.parse(check.stdout).code).toBe('stale');
  });
});

/**
 * Явный базис `record --base <rev>` (#3371, доработка 21.11.2026).
 *
 * Первая боевая запись по путям протухла в тот же день: вердикт `pass` записан, diff закоммичен,
 * `origin/main` за это время ушёл вперёд, и в файл из scope (`docs/PROBLEM_MEMORY.md`) приехали
 * чужие строки. После push базис по умолчанию равен HEAD, пути задачи с ним совпадают, и защита
 * «ни один путь не отличается от базиса» отклоняла перезапись — карточка не могла уйти в `testing`.
 */
const SHARED_DOC = 'docs/memory.md';
const SHARED_LINES = Array.from({ length: 12 }, (_, index) => `entry ${index + 1}`);
const BASE_TASK_PATHS = ['scripts/ai-assist/app.ts', SHARED_DOC];

const head = (): string => git(work, 'rev-parse', 'HEAD').trim();

/** Общий документ, который правят и задача, и соседняя сессия: он есть в базисе обоих клонов. */
const seedSharedDoc = (): void => {
  write(work, SHARED_DOC, `${SHARED_LINES.join('\n')}\n`);
  git(work, 'add', SHARED_DOC);
  git(work, 'commit', '-qm', 'docs: shared memory');
  git(work, 'push', '-q', 'origin', 'main');
  git(peer, 'pull', '-q', '--ff-only', 'origin', 'main');
};

/** Задача: новый файл и запись в конец общего документа. */
const makeSharedDocTask = (): void => {
  write(work, 'scripts/ai-assist/app.ts', 'export const app = 1;\n');
  fs.appendFileSync(path.join(work, SHARED_DOC), 'task entry\n');
};

/** Сосед пушит запись в начало того же документа; рабочий чекаут её только получил (fetch). */
const pushForeignEntryIntoSharedDoc = (): void => {
  write(peer, SHARED_DOC, `${['foreign entry', ...SHARED_LINES].join('\n')}\n`);
  git(peer, 'commit', '-qam', 'docs: foreign entry in shared memory');
  git(peer, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
};

const commitTask = (): void => {
  git(work, 'add', ...BASE_TASK_PATHS);
  git(work, 'commit', '-qm', 'feat: task (#2456)');
};

describe('review-gate explicit base (#3371)', () => {
  it('re-records after push when a merge brought foreign lines into a scope file', () => {
    seedSharedDoc();
    makeSharedDocTask();
    makeForeignChanges();
    const beforeTask = head();
    expect(recordWith('--paths', BASE_TASK_PATHS.join(',')).status).toBe(0);
    commitTask();
    expectOpen();

    pushForeignEntryIntoSharedDoc();
    git(work, 'merge', '-q', '--no-edit', 'origin/main');
    expectStale(SHARED_DOC);
    git(work, 'push', '-q', 'origin', 'main');

    // Прежнее лекарство после push не работает: базис = HEAD. Отказ называет выход.
    const plain = recordWith('--paths', BASE_TASK_PATHS.join(','));
    expect(plain.status).toBe(2);
    expect(plain.stderr).toContain('ни один путь задачи не отличается от базиса');
    expect(plain.stderr).toContain('--base <sha до коммита задачи>');
    expectStale(SHARED_DOC);

    const { status, output, verdict } = recordWith('--paths', BASE_TASK_PATHS.join(','), '--base', beforeTask);
    expect(status).toBe(0);
    // Между базисом и HEAD: коммит задачи, чужой коммит и слияние — расстояние видно в записи.
    expect(output).toMatchObject({ base: beforeTask, base_explicit: true, base_distance: 3, scope_mode: 'paths', paths: 2 });
    expect(verdict).toMatchObject({ base: beforeTask, base_explicit: true, base_distance: 3, scope_mode: 'paths' });
    expect(Object.keys(verdict?.scope ?? {}).sort()).toEqual([...BASE_TASK_PATHS].sort());
    expectOpen();
    const shown = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work });
    expect(JSON.parse(shown.stdout).verdict.base_explicit).toBe(true);
    // Явный базис и расстояние до HEAD видны и в ответе хука на переход, не только в `show` (#3472).
    const gate = preHook();
    expect(gate.decision).toBe('allow');
    expect(gate.message).toContain(`явный базис ${beforeTask.slice(0, 12)}, base_distance=3`);

    // Сосед продолжает работать в общем дереве — вердикт держится; правка файла scope — ломает.
    fs.appendFileSync(path.join(work, 'docs/other.md'), 'second foreign edit\n');
    write(work, 'scripts/foreign-tool.js', 'module.exports = 1;\n');
    expectOpen();
    fs.appendFileSync(path.join(work, SHARED_DOC), 'late task edit\n');
    expectStale(SHARED_DOC);
  });

  it('re-records before push against the merge-base, the same as the default base, and survives the push', () => {
    seedSharedDoc();
    makeSharedDocTask();
    recordWith('--paths', BASE_TASK_PATHS.join(','));
    commitTask();
    pushForeignEntryIntoSharedDoc();
    git(work, 'merge', '-q', '--no-edit', 'origin/main');
    expectStale(SHARED_DOC);

    const mergeBase = git(work, 'merge-base', 'origin/main', 'HEAD').trim();
    const explicit = recordWith('--paths', BASE_TASK_PATHS.join(','), '--base', mergeBase).verdict;
    const byDefault = recordWith('--paths', BASE_TASK_PATHS.join(',')).verdict;
    expect(preHook().message).not.toContain('base_distance');
    expect(explicit?.base_explicit).toBe(true);
    expect(byDefault?.base_explicit).toBeUndefined();
    expect(byDefault?.base).toBe(mergeBase);
    expect(byDefault?.fingerprint).toBe(explicit?.fingerprint);

    git(work, 'push', '-q', 'origin', 'main');
    expectOpen();
  });

  it('refuses a base that is not a commit, not an ancestor of HEAD, or equal to the task content', () => {
    seedSharedDoc();
    const beforeTask = head();
    makeSharedDocTask();
    pushForeignEntryIntoSharedDoc();
    const paths = BASE_TASK_PATHS.join(',');

    const unknown = recordWith('--paths', paths, '--base', 'no-such-rev');
    expect(unknown.status).toBe(2);
    expect(unknown.stderr).toContain('такого коммита в репозитории нет');

    // origin/main ушёл вперёд и не слит: коммит существует, но HEAD от него не происходит.
    const ahead = recordWith('--paths', paths, '--base', 'origin/main');
    expect(ahead.status).toBe(2);
    expect(ahead.stderr).toContain('не предок HEAD');

    const bare = recordWith('--paths', paths, '--base');
    expect(bare.status).toBe(2);
    expect(bare.stderr).toContain('--base требует значение');

    // Без списка путей явный базис затянул бы в scope чужие коммиты.
    const tree = recordWith('--base', beforeTask);
    expect(tree.status).toBe(2);
    expect(tree.stderr).toContain('только со списком путей задачи');

    // С явным базисом каждый путь обязан от него отличаться: нетронутый файл в списке — отказ.
    const padded = recordWith('--paths', `${paths},package.json`, '--base', beforeTask);
    expect(padded.status).toBe(2);
    expect(padded.stderr).toContain('каждый путь задачи должен от него отличаться');
    expect(padded.stderr).toContain('package.json');

    // Базис, с которым содержимое путей совпадает, отпечатал бы «ничего».
    commitTask();
    const same = recordWith('--paths', paths, '--base', 'HEAD');
    expect(same.status).toBe(2);
    expect(same.stderr).toContain('ни один путь задачи не отличается от базиса');
    expect(same.stderr).not.toContain('передай базис явно');

    expect(fs.existsSync(verdictFile())).toBe(false);
  });
});

/**
 * Вердикт в другом рабочем дереве репозитория (#3472, повтор REVIEW-GATE-FINGERPRINT-FOREIGN-WORKTREE-001
 * 12.12.2026 на #3680).
 *
 * Харнесс запускает хук из основного чекаута (`CLAUDE_PROJECT_DIR`), а ревью шло в
 * `.claude/worktrees/*`: вердикт лежал в `<worktree>/.codex-temp/review-gate/<id>.json`, и переход
 * `review → testing` отклонялся как `missing`, хотя ревью пройдено и код запушен.
 */
const WORKTREE_NAME = 'harness-worktree';

const addWorktree = (): string => {
  const tree = path.join(sandbox, WORKTREE_NAME);
  git(work, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');
  return tree;
};

/** Правка задачи в отдельном дереве и запись вердикта там же. */
const reviewInWorktree = (tree: string, verdict: 'pass' | 'changes_requested' = 'pass'): void => {
  write(tree, 'scripts/ai-assist/app.ts', 'export const app = 1;\n');
  const result = runNodeCli(
    [HOOK, 'record', '--task', String(TASK_ID), '--verdict', verdict, '--paths', 'scripts/ai-assist/app.ts'],
    { CLAUDE_PROJECT_DIR: tree },
  );
  expect(result.status).toBe(0);
  expect(fs.existsSync(verdictFileIn(tree))).toBe(true);
};

describe('review-gate verdict in another worktree (#3472)', () => {
  it('opens the gate from the main checkout by a verdict recorded in a worktree, and names the tree', () => {
    const tree = addWorktree();
    reviewInWorktree(tree);
    // Обычный порядок: коммит в дереве задачи и push его HEAD в main.
    git(tree, 'add', 'scripts/ai-assist/app.ts');
    git(tree, 'commit', '-qm', 'feat: task (#2456)');
    git(tree, 'push', '-q', 'origin', 'HEAD:main');
    expect(fs.existsSync(verdictFile())).toBe(false);

    const gate = preHook(work);
    expect(gate.decision).toBe('allow');
    expect(gate.message).toContain('переход в testing разрешён');
    expect(gate.message).toContain('вердикт из рабочего дерева');
    expect(gate.message).toContain(WORKTREE_NAME);

    const shown = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work });
    expect(shown.status).toBe(0);
    expect(JSON.parse(shown.stdout)).toMatchObject({ gate: 'open', code: 'pass', verdict_tree: expect.stringContaining(WORKTREE_NAME) });
  });

  it('keeps the gate closed when the reviewed file changed in the worktree after the verdict', () => {
    const tree = addWorktree();
    reviewInWorktree(tree);
    // В основном чекауте лежит файл с проверенным содержимым: отпечаток считается не по нему.
    write(work, 'scripts/ai-assist/app.ts', 'export const app = 1;\n');
    fs.appendFileSync(path.join(tree, 'scripts/ai-assist/app.ts'), 'export const late = 2;\n');

    const gate = preHook(work);
    expect(gate.decision).toBe('deny');
    expect(gate.message).toContain('(stale)');
    expect(gate.message).toContain(WORKTREE_NAME);
    expect(gate.reason).toContain('код изменился после ревью');
    expect(gate.reason).toContain('scripts/ai-assist/app.ts');
    expect(gate.reason).toContain(WORKTREE_NAME);
  });

  it('takes the freshest verdict across the trees, whatever it says', () => {
    const tree = addWorktree();
    makeTaskChanges();
    expect(recordWith('--paths', TASK_PATHS.join(',')).status).toBe(0);
    setRecordedAt(work, 2);
    reviewInWorktree(tree, 'changes_requested');

    // Поздний возврат на доработку перекрывает ранний `pass` основного чекаута.
    const returned = preHook(work);
    expect(returned.decision).toBe('deny');
    expect(returned.message).toContain('(changes_requested)');
    expect(returned.message).toContain(WORKTREE_NAME);

    // Вердикт основного чекаута свежее — он и действует, как до #3472: дерево в ответе не названо.
    setRecordedAt(tree, 3);
    const own = preHook(work);
    expect(own.decision).toBe('allow');
    expect(own.message).not.toContain('рабочего дерева');
    expect(own.message).not.toContain(WORKTREE_NAME);
    expectOpen();

    // Из дерева задачи виден тот же свежий вердикт основного чекаута, но чужое дерево открывает
    // гейт только запушенным содержимым.
    const unpushed = preHook(tree);
    expect(unpushed.decision).toBe('deny');
    expect(unpushed.message).toContain('(unpushed)');
    expect(unpushed.reason).toContain('не совпадает с origin/main');
    git(work, 'add', ...TASK_PATHS);
    git(work, 'commit', '-qm', 'feat: task (#2456)');
    git(work, 'push', '-q', 'origin', 'main');
    const fromTree = preHook(tree);
    expect(fromTree.decision).toBe('allow');
    expect(fromTree.message).toContain('вердикт из рабочего дерева');
  });

  it('does not let a fresh pass of a forgotten worktree open the gate for code it never pushed', () => {
    const tree = addWorktree();
    reviewInWorktree(tree);
    // Основной чекаут уносит в main другой, непроверенный код задачи.
    write(work, 'scripts/ai-assist/app.ts', 'export const app = 2;\n');
    git(work, 'add', 'scripts/ai-assist/app.ts');
    git(work, 'commit', '-qm', 'feat: unreviewed (#2456)');
    git(work, 'push', '-q', 'origin', 'main');

    const gate = preHook(work);
    expect(gate.decision).toBe('deny');
    expect(gate.message).toContain('(unpushed)');
    expect(gate.reason).toContain('scripts/ai-assist/app.ts');
    expect(gate.reason).toContain(WORKTREE_NAME);
  });

  it('reports a missing verdict across all worktrees', () => {
    addWorktree();
    const gate = preHook(work);
    expect(gate.decision).toBe('deny');
    expect(gate.message).toContain('(missing)');
    expect(gate.reason).toContain('ни в одном из 2 рабочих деревьев репозитория');
  });
});

/**
 * Внутренняя ошибка хука (#3472). Раньше любое исключение пропускало вызов: сломанный гейт
 * открывался сам. Пример ошибки из жизни — мусор в `REVIEW_GATE_MAX_AGE_HOURS`: `NaN` в сравнении
 * возраста делал вердикт бессрочным.
 */
describe('review-gate internal error (#3472)', () => {
  const BROKEN_ENV = { REVIEW_GATE_MAX_AGE_HOURS: 'сутки' };

  it('denies the transition to testing with a way out instead of letting it through', () => {
    makeTaskChanges();
    expect(recordWith('--paths', TASK_PATHS.join(',')).status).toBe(0);
    setRecordedAt(work, 48);
    expect(preHook().message).toContain('(expired)');

    const gate = preHook(work, BROKEN_ENV);
    expect(gate.decision).toBe('deny');
    expect(gate.message).toContain('хук упал');
    expect(gate.message).toContain('REVIEW_GATE_MAX_AGE_HOURS');
    expect(gate.message).toContain('заблокирован до проверки');
    expect(gate.reason).toContain(`show --task ${TASK_ID}`);
    expect(gate.reason).toContain('REVIEW_GATE_BYPASS=1');

    // Та же ошибка видна напрямую — первый шаг из отказа.
    const shown = runNodeCli([HOOK, 'show', '--task', String(TASK_ID)], { CLAUDE_PROJECT_DIR: work, ...BROKEN_ENV });
    expect(shown.status).toBe(2);
    expect(shown.stderr).toContain('REVIEW_GATE_MAX_AGE_HOURS');

    // Аварийный обход остаётся рабочим и видимым и при сломанной проверке.
    const bypass = preHook(work, { ...BROKEN_ENV, REVIEW_GATE_BYPASS: '1' });
    expect(bypass.decision).toBe('allow');
    expect(bypass.message).toContain('обход по REVIEW_GATE_BYPASS=1');
  });

  it('does not block calls it cannot classify or has nothing to block in', () => {
    // Неразобранный вход: неизвестно, переход ли это в testing — борд не встаёт, пропуск виден.
    const garbage = runHook('not json');
    expect(garbage.decision).toBe('allow');
    expect(garbage.message).toContain('вход хука не разобран');

    // PostToolUse: статус уже изменён, запрещать нечего — только сообщение.
    makeTaskChanges();
    expect(recordWith('--paths', TASK_PATHS.join(',')).status).toBe(0);
    const post = runHook(
      JSON.stringify({
        hook_event_name: 'PostToolUse',
        tool_name: UPDATE_TOOL,
        tool_input: { task_id: TASK_ID, status: 'review' },
        tool_response: { structuredContent: { id: TASK_ID, area: 'front', status: 'review', title: 'Fixture' } },
      }),
      work,
      BROKEN_ENV,
    );
    expect(post.decision).toBe('allow');
    expect(post.message).toContain('хук упал');
    expect(post.message).toContain('переход НЕ проверен');
  });

  it('lets a backend card into testing only with commits that reached backend master', async () => {
    // Борд: чётный id — backend-карточка, нечётный — frontend.
    const board = await startStubServer(`
      const http = require('node:http');
      const server = http.createServer((req, res) => {
        const id = Number(req.url.split('/').filter(Boolean).pop());
        res.end(JSON.stringify({ id, area: id % 2 ? 'front' : 'back' }));
      });
      server.listen(0, '127.0.0.1', () => process.stdout.write('PORT=' + server.address().port + '\\n'));
    `, sandbox);
    const env = { METRAVEL_TASK_BOARD_API_BASE: `${board.origin}/`, METRAVEL_TASK_BOARD_API_TOKEN: 'fixture' };
    const backend = path.join(sandbox, 'metravel-backend');
    git(sandbox, 'init', '-q', '-b', 'master', backend);
    git(backend, 'commit', '-q', '--allow-empty', '-m', 'delivered');
    const delivered = git(backend, 'rev-parse', 'HEAD').trim();
    git(backend, 'update-ref', 'refs/remotes/origin/master', delivered);
    git(backend, 'commit', '-q', '--allow-empty', '-m', 'local only');
    const local = git(backend, 'rev-parse', 'HEAD').trim();
    const move = (description?: string, root: string = work, taskId = TASK_ID, extra = {}) =>
      runHook(JSON.stringify({
        hook_event_name: 'PreToolUse',
        tool_name: UPDATE_TOOL,
        tool_input: { task_id: taskId, status: 'testing', area: 'back', description },
      }), root, { ...env, ...extra });

    expect(move(`Контракт\n\nBackend master: ${delivered}\n`).decision).toBe('allow');
    // Релизная сессия работает из worktree, который лежит не рядом с backend-репозиторием.
    const tree = path.join(sandbox, 'nested', 'release');
    git(work, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');
    expect(move(`Backend master: ${delivered}`, tree).decision).toBe('allow');
    expect(move().decision).toBe('deny');
    expect(move(`Диагностика на ${delivered}`).decision).toBe('deny');
    const mixed = move(`Backend master: ${delivered}\nBackend master: ${local}`);
    expect(mixed.decision).toBe('deny');
    expect(mixed.reason).toContain(local);
    expect(mixed.reason).not.toContain(delivered);
    expect(move(`Backend master: ${delivered}\nBackend master: ${local} (миграция)`).decision).toBe('deny');

    // `area=back` в вызове не делает frontend-карточку backend-карточкой.
    const front = move(`Backend master: ${delivered}`, work, TASK_ID + 1);
    expect(front.decision).toBe('deny');
    expect(front.reason).toContain('область front');
    expect(move(undefined, work, TASK_ID, { REVIEW_GATE_BYPASS: '1' }).decision).toBe('allow');

    fs.renameSync(backend, `${backend}-gone`);
    expect(move(`Backend master: ${delivered}`).decision).toBe('deny');
    fs.renameSync(`${backend}-gone`, backend);
    board.stop();
    expect(move(`Backend master: ${delivered}`, work, TASK_ID, { METRAVEL_TASK_BOARD_API_BASE: 'http://127.0.0.1:9/' }).reason).toContain('не удалось прочитать');
  });

  it('names the backend route when the call carries no area', () => {
    expect(preHook().reason).toContain('area=back');
  });
});
