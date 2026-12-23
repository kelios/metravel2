import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir, removeDir, runCli, runNodeCli } from './cli-test-utils';

/**
 * Подъём коммита задачи на ушедший `origin/main` без stash (`scripts/lift-task-commit.js`, #3472).
 *
 * 21.11.2026 у роли `code-review-gate` не было разрешённого способа: между вердиктом и push
 * `origin/main` уходил вперёд, а `git rebase` в общем чекауте отказывал из-за незакоммиченных
 * файлов соседних сессий. Линейный коммит четыре раза собирали руками (`merge-tree` +
 * `commit-tree`, `reset --keep` + `cherry-pick`). Скрипт гоняется как процесс на временном
 * репозитории с bare-origin и соседним клоном.
 *
 * #4200: первым в PATH бывает старый git (на рабочей машине 2.33.0 перед 2.54.0). Скрипт и
 * фикстуры берут первый git с нужным `merge-tree`; если такого на машине нет, сценарии подъёма
 * пропускаются с причиной в имени набора, а отказ самого скрипта проверяется всегда.
 * Выбранный git запускается со своим каталогом подкоманд: pre-push старого git отдаёт Jest
 * `GIT_EXEC_PATH`, и новый git с ним вызывал бы чужие `rev-list` и `maintenance`.
 */

const { MIN_GIT, findSuitableGit } = require('@/scripts/lift-task-commit');
const { OWN_EXEC_PATH_ENV, findGit, parseGitVersion, describeFoundGit } = require('@/scripts/lib/gitBinary');

const SCRIPT = path.join(process.cwd(), 'scripts/lift-task-commit.js');
const GIT: { bin: string | null; version: string; found: { bin: string; version: string }[] } = findSuitableGit();
const describeWithGit = GIT.bin ? describe : describe.skip;
const SKIP_REASON = GIT.bin ? '' : ` — пропущен: нет git ${MIN_GIT.join('.')} или новее (${describeFoundGit(GIT.found)})`;
const FILE_LINES = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`);

let sandbox: string;
let work: string;
let peer: string;

const git = (cwd: string, ...args: string[]): string => {
  const result = runCli(GIT.bin ?? 'git', args, {
    cwd,
    timeoutMs: 10000,
    env: {
      GIT_AUTHOR_NAME: 'task-author',
      GIT_AUTHOR_EMAIL: 'task@test.local',
      GIT_COMMITTER_NAME: 'lift-test',
      GIT_COMMITTER_EMAIL: 'lift@test.local',
      // Jest из pre-push старого git наследует его каталог подкоманд.
      ...OWN_EXEC_PATH_ENV,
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

const read = (root: string, rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const rev = (cwd: string, ref = 'HEAD'): string => git(cwd, 'rev-parse', ref).trim();
const subjects = (cwd: string, range: string): string[] => git(cwd, 'log', '--reverse', '--format=%s', range).split('\n').filter(Boolean);

type Report = {
  applied: boolean;
  alreadyOnTop?: boolean;
  oldHead: string;
  newHead: string;
  lifted: { from: string; to: string; subject: string }[];
  dropped: { from: string; subject: string }[];
  mergedWithUpstream: string[];
};

type LiftResult = { status: number; stdout: string; stderr: string; report: Report | null };

const liftWithEnv = (env: Record<string, string>, cwd: string, ...args: string[]): LiftResult => {
  const result = runNodeCli([SCRIPT, ...args, '--json'], { GIT_COMMITTER_NAME: 'lift-test', GIT_COMMITTER_EMAIL: 'lift@test.local', ...env }, { cwd });
  return { ...result, report: result.status === 0 ? JSON.parse(result.stdout) : null };
};
const lift = (cwd: string, ...args: string[]): LiftResult => liftWithEnv({}, cwd, ...args);

/** Каталог с исполняемым `git`, который только называет свою версию: порядок PATH без установки git. */
const makeFakeGitDir = (root: string, name: string, versionLine: string): string => {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\necho "${versionLine}"\n`, { mode: 0o755 });
  return dir;
};

/** Каталог подкоманд «другого git»: любая подкоманда из него падает и называет себя. */
const makeForeignGitCore = (root: string): string => {
  const dir = path.join(root, 'foreign-git-core');
  fs.mkdirSync(dir, { recursive: true });
  const script = '#!/bin/sh\necho "foreign git core was used: $0 $*" >&2\nexit 97\n';
  for (const name of ['git', 'git-upload-pack', 'git-receive-pack', 'git-remote-https', 'git-maintenance']) {
    fs.writeFileSync(path.join(dir, name), script, { mode: 0o755 });
  }
  return dir;
};

/** Коммит задачи в рабочем чекауте: новый файл и правка конца общего файла. */
const commitTask = (root: string = work, subject = 'feat: task (#3472)'): string => {
  write(root, 'scripts/task.js', 'module.exports = 1;\n');
  write(root, 'docs/shared.md', `${[...FILE_LINES, 'task line'].join('\n')}\n`);
  git(root, 'add', 'scripts/task.js', 'docs/shared.md');
  git(root, 'commit', '-qm', subject);
  return rev(root);
};

/** Чужой коммит в `origin/main` из соседнего клона; рабочий чекаут его только получил (fetch). */
const pushUpstream = (rel: string, content: string, subject = 'docs: upstream edit'): string => {
  write(peer, rel, content);
  git(peer, 'add', rel);
  git(peer, 'commit', '-qm', subject);
  git(peer, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
  return rev(peer);
};

/** Соседняя сессия в том же дереве: правка tracked-файла, `git add` нового файла и untracked. */
const makeForeignChanges = (root: string = work): void => {
  fs.appendFileSync(path.join(root, 'docs/other.md'), 'foreign uncommitted edit\n');
  write(root, 'scripts/foreign-staged.js', 'module.exports = "staged";\n');
  git(root, 'add', 'scripts/foreign-staged.js');
  write(root, 'openspec/changes/foreign/proposal.md', '# foreign\n');
};

const FOREIGN_STATUS = ['A  scripts/foreign-staged.js', ' M docs/other.md', '?? openspec/'].sort();
const status = (cwd: string): string[] => git(cwd, 'status', '--porcelain').split('\n').filter(Boolean).sort();

beforeEach(() => {
  sandbox = makeTempDir('metravel-lift-task-commit-');
});

afterEach(() => {
  removeDir(sandbox);
});

describe('lift-task-commit in the review gate role', () => {
  const readRepoFile = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

  it('is the one named way to move the task commit, and guard bypasses are spelled out', () => {
    const role = readRepoFile('.claude/agents/code-review-gate.md');
    expect(role).toContain('node scripts/lift-task-commit.js --apply');
    // Разрешённые mutating-команды роли перечислены закрытым списком: скрипт в нём.
    expect(role).toMatch(/Единственные разрешённые mutating\s+git-команды[^.]*lift-task-commit\.js --apply/);
    // В main коммитит и пушит только релизная сессия: роль сдаёт diff в её очередь.
    expect(role).toContain('node scripts/release-queue.js submit <имя> --tasks <id>');
    expect(role).not.toContain('git push origin main');
    expect(role).toMatch(/`git stash`, `rebase`, `reset`, `cherry-pick`[\s\S]{0,80}не используй/);
    // Обходы стражей 22.11.2026: `--no-verify` запрещён, `SKIP_PREFLIGHT=1` — с названной карточкой.
    expect(role).toMatch(/`--no-verify` у `git commit` и `git push` запрещён всегда/);
    expect(role).toMatch(/`SKIP_PREFLIGHT=1` допустим только/);

    const board = readRepoFile('docs/TASK_BOARD_MCP.md');
    expect(board).toContain('node scripts/lift-task-commit.js --apply');
    expect(board).toContain('`--no-verify` у `git commit` и `git push` запрещён всегда');
  });
});

describe('lift-task-commit git choice (#4200)', () => {
  it('takes the first git in PATH that is new enough, not the first one', () => {
    const old = makeFakeGitDir(sandbox, 'old', 'git version 2.33.0');
    const fresh = makeFakeGitDir(sandbox, 'fresh', 'git version 2.40.1');
    const newer = makeFakeGitDir(sandbox, 'newer', 'git version 3.1.0 (Apple Git-200)');
    const env = (...dirs: string[]) => ({ PATH: dirs.join(path.delimiter) });

    expect(findGit({ min: MIN_GIT, env: env(old, fresh, newer) })).toEqual({
      bin: path.join(fresh, 'git'),
      version: 'git version 2.40.1',
      found: [
        { bin: path.join(old, 'git'), version: 'git version 2.33.0' },
        { bin: path.join(fresh, 'git'), version: 'git version 2.40.1' },
      ],
    });
    // Старшая версия больше при любом минорном номере.
    expect(findGit({ min: MIN_GIT, env: env(old, newer) }).bin).toBe(path.join(newer, 'git'));
    expect(findGit({ min: MIN_GIT, env: env(old) })).toEqual({
      bin: null,
      version: '',
      found: [{ bin: path.join(old, 'git'), version: 'git version 2.33.0' }],
    });
    expect(parseGitVersion('git version 2.54.0 (Apple Git-157)')).toEqual([2, 54]);
  });

  it('skips what is not a runnable git and counts one binary once', () => {
    const old = makeFakeGitDir(sandbox, 'old', 'git version 2.33.0');
    const notGit = makeFakeGitDir(sandbox, 'not-git', 'xcode-select: note: no developer tools were found');
    const notExecutable = makeFakeGitDir(sandbox, 'not-executable', 'git version 2.50.0');
    fs.chmodSync(path.join(notExecutable, 'git'), 0o644);
    const alias = path.join(sandbox, 'alias');
    fs.symlinkSync(old, alias);
    const missing = path.join(sandbox, 'missing');

    const result = findGit({ min: MIN_GIT, env: { PATH: [missing, notGit, notExecutable, alias, old].join(path.delimiter) } });
    expect(result.bin).toBeNull();
    expect(result.found).toEqual([{ bin: path.join(alias, 'git'), version: 'git version 2.33.0' }]);
    expect(describeFoundGit(result.found)).toBe(`${path.join(alias, 'git')} — git version 2.33.0`);
    expect(describeFoundGit(findGit({ min: MIN_GIT, env: { PATH: '' } }).found)).toBe('git в PATH не найден');
  });

  it('refuses before any git command when PATH has no suitable git, naming what it found', () => {
    const old = makeFakeGitDir(sandbox, 'old', 'git version 2.33.0');
    const result = liftWithEnv({ PATH: old }, sandbox, '--apply');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`нужен git ${MIN_GIT.join('.')} или новее`);
    expect(result.stderr).toContain(`${path.join(old, 'git')} — git version 2.33.0`);
  });
});

describeWithGit(`lift-task-commit${SKIP_REASON}`, () => {
  beforeEach(() => {
    const origin = path.join(sandbox, 'origin.git');
    work = path.join(sandbox, 'work');
    peer = path.join(sandbox, 'peer');

    git(sandbox, 'init', '-q', '--bare', '-b', 'main', origin);
    git(sandbox, 'init', '-q', '-b', 'main', work);
    write(work, 'docs/shared.md', `${FILE_LINES.join('\n')}\n`);
    write(work, 'docs/other.md', 'other\n');
    write(work, 'docs/upstream.md', 'upstream\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', 'base');
    git(work, 'remote', 'add', 'origin', origin);
    git(work, 'push', '-q', 'origin', 'main');
    git(sandbox, 'clone', '-q', origin, peer);
  });

  it('works when an older git stands first in PATH (#4200)', () => {
    const taskCommit = commitTask();
    const upstream = pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');
    const old = makeFakeGitDir(sandbox, 'old-git-first', 'git version 2.33.0');

    const { status: code, report } = liftWithEnv({ PATH: [old, process.env.PATH].join(path.delimiter) }, work, '--apply');
    expect(code).toBe(0);
    expect(report).toMatchObject({ applied: true, oldHead: taskCommit });
    expect(rev(work, 'HEAD^')).toBe(upstream);
  });

  it('runs the chosen git with its own subcommands when another git started the process (#4200)', () => {
    const inherited = process.env.GIT_EXEC_PATH;
    process.env.GIT_EXEC_PATH = makeForeignGitCore(sandbox);
    try {
      // Фикстуры (commit, push, fetch) и сам подъём идут с унаследованной переменной.
      const taskCommit = commitTask();
      const upstream = pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');

      // Команды подъёма — встроенные в git и чужой каталог не трогают, поэтому скрипт
      // запускает git через обёртку, которая записывает полученный GIT_EXEC_PATH.
      const wrapper = path.join(sandbox, 'recording-git');
      const log = path.join(sandbox, 'exec-path.log');
      fs.mkdirSync(wrapper, { recursive: true });
      fs.writeFileSync(
        path.join(wrapper, 'git'),
        `#!/bin/sh\n[ "$1" = "--version" ] || echo "\${GIT_EXEC_PATH-unset}|$1" >> "${log}"\nexec "${GIT.bin}" "$@"\n`,
        { mode: 0o755 },
      );

      const { status: code, stderr, report } = liftWithEnv({ PATH: [wrapper, process.env.PATH].join(path.delimiter) }, work, '--apply');
      expect(stderr).not.toContain('foreign git core was used');
      const calls = read(sandbox, 'exec-path.log').split('\n').filter(Boolean);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.filter((line) => !line.startsWith('|'))).toEqual([]);
      expect(code).toBe(0);
      expect(report).toMatchObject({ applied: true, oldHead: taskCommit });
      expect(rev(work, 'HEAD^')).toBe(upstream);
      git(work, 'push', '-q', 'origin', 'main');
      expect(rev(work, 'origin/main')).toBe(rev(work));
    } finally {
      if (inherited === undefined) delete process.env.GIT_EXEC_PATH;
      else process.env.GIT_EXEC_PATH = inherited;
    }
  });

  it('lifts the task commit onto a moved origin/main and leaves foreign uncommitted files as they were', () => {
    const taskCommit = commitTask();
    const upstream = pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');
    makeForeignChanges();
    expect(status(work)).toEqual(FOREIGN_STATUS);

    const { status: code, report } = lift(work, '--apply');
    expect(code).toBe(0);
    expect(report).toMatchObject({ applied: true, oldHead: taskCommit, mergedWithUpstream: [], dropped: [] });
    expect(report?.lifted).toEqual([{ from: taskCommit, to: rev(work), subject: 'feat: task (#3472)' }]);

    // Линейно: коммит задачи стоит прямо на origin/main, слияния нет.
    expect(rev(work, 'HEAD^')).toBe(upstream);
    expect(subjects(work, 'origin/main..HEAD')).toEqual(['feat: task (#3472)']);
    expect(git(work, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe('main');
    expect(git(work, 'log', '-1', '--format=%an <%ae>|%B').trim()).toBe('task-author <task@test.local>|feat: task (#3472)');
    // Дерево: файлы задачи на месте, чужой коммит приехал, чужое незакоммиченное не тронуто.
    expect(read(work, 'scripts/task.js')).toBe('module.exports = 1;\n');
    expect(read(work, 'docs/upstream.md')).toBe('upstream\nforeign pushed line\n');
    expect(read(work, 'docs/other.md')).toBe('other\nforeign uncommitted edit\n');
    expect(status(work)).toEqual(FOREIGN_STATUS);
    expect(git(work, 'stash', 'list').trim()).toBe('');

    // Push проходит обычным fast-forward.
    git(work, 'push', '-q', 'origin', 'main');
    expect(rev(work, 'origin/main')).toBe(rev(work));
  });

  it('lifts several commits in order and names task files that received upstream lines', () => {
    commitTask();
    write(work, 'scripts/task-second.js', 'module.exports = 2;\n');
    git(work, 'add', 'scripts/task-second.js');
    git(work, 'commit', '-qm', 'test: task follow-up (#3472)');
    // Сосед дописал начало того же документа: строки не пересекаются, содержимое сливается.
    pushUpstream('docs/shared.md', `${['foreign entry', ...FILE_LINES].join('\n')}\n`);

    const { status: code, report } = lift(work, '--apply');
    expect(code).toBe(0);
    expect(subjects(work, 'origin/main..HEAD')).toEqual(['feat: task (#3472)', 'test: task follow-up (#3472)']);
    expect(read(work, 'docs/shared.md')).toBe(`${['foreign entry', ...FILE_LINES, 'task line'].join('\n')}\n`);
    // Blob файла задачи изменился — вердикт ревью по нему перезаписывают с `--base`.
    expect(report?.mergedWithUpstream).toEqual(['docs/shared.md']);
    expect(status(work)).toEqual([]);
  });

  it('refuses a conflicting commit before touching anything', () => {
    const taskCommit = commitTask();
    pushUpstream('docs/shared.md', `${[...FILE_LINES, 'foreign line in the same place'].join('\n')}\n`);
    makeForeignChanges();

    const result = lift(work, '--apply');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('без конфликта: docs/shared.md');
    expect(result.stderr).toContain('Ничего не изменено');
    expect(rev(work)).toBe(taskCommit);
    expect(status(work)).toEqual(FOREIGN_STATUS);
    expect(read(work, 'docs/shared.md')).toContain('task line');
  });

  it('refuses when a foreign uncommitted edit sits in a file that origin/main changes', () => {
    const taskCommit = commitTask();
    pushUpstream('docs/other.md', 'other\nforeign pushed line\n');
    makeForeignChanges();

    const result = lift(work, '--apply');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('docs/other.md');
    expect(result.stderr).toContain('Ничего не изменено');
    expect(result.stderr).toContain('stash не используется');
    expect(rev(work)).toBe(taskCommit);
    expect(status(work)).toEqual(FOREIGN_STATUS);
    expect(read(work, 'docs/other.md')).toBe('other\nforeign uncommitted edit\n');
  });

  it('plans without moving HEAD in --dry-run and requires an explicit mode', () => {
    const taskCommit = commitTask();
    const upstream = pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');
    makeForeignChanges();

    const plan = lift(work, '--dry-run');
    expect(plan.status).toBe(0);
    expect(plan.report).toMatchObject({ applied: false, oldHead: taskCommit });
    expect(plan.report?.lifted).toHaveLength(1);
    expect(rev(work, `${plan.report?.newHead}^`)).toBe(upstream);
    expect(rev(work)).toBe(taskCommit);
    expect(read(work, 'docs/upstream.md')).toBe('upstream\n');
    expect(status(work)).toEqual(FOREIGN_STATUS);

    const noMode = lift(work);
    expect(noMode.status).toBe(2);
    expect(noMode.stderr).toContain('--dry-run or --apply');
    const typo = lift(work, '--aply');
    expect(typo.status).toBe(2);
    expect(rev(work)).toBe(taskCommit);
  });

  it('does nothing when HEAD already sits on origin/main and refuses histories it cannot linearize', () => {
    const noCommits = lift(work, '--apply');
    expect(noCommits.status).toBe(1);
    expect(noCommits.stderr).toContain('своих коммитов поверх origin/main нет');

    const taskCommit = commitTask();
    const onTop = lift(work, '--apply');
    expect(onTop.status).toBe(0);
    expect(onTop.report).toMatchObject({ alreadyOnTop: true, applied: false, lifted: [] });
    expect(rev(work)).toBe(taskCommit);

    // Уже слитая история пушится как есть: слияние скрипт не переписывает.
    pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');
    git(work, 'merge', '-q', '--no-edit', 'origin/main');
    const merged = rev(work);
    pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\nsecond\n');
    const withMerge = lift(work, '--apply');
    expect(withMerge.status).toBe(1);
    expect(withMerge.stderr).toContain('есть слияние');
    expect(rev(work)).toBe(merged);
  });

  it('lifts a detached HEAD of a harness worktree without touching the main checkout', () => {
    const tree = path.join(sandbox, 'harness-worktree');
    git(work, 'worktree', 'add', '-q', '--detach', tree, 'origin/main');
    const taskCommit = commitTask(tree);
    const upstream = pushUpstream('docs/upstream.md', 'upstream\nforeign pushed line\n');
    makeForeignChanges(work);
    const mainHead = rev(work);

    const { status: code, report } = lift(tree, '--apply');
    expect(code).toBe(0);
    expect(report).toMatchObject({ applied: true, oldHead: taskCommit });
    expect(rev(tree, 'HEAD^')).toBe(upstream);
    expect(git(tree, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe('HEAD');
    expect(status(tree)).toEqual([]);
    expect(rev(work)).toBe(mainHead);
    expect(status(work)).toEqual(FOREIGN_STATUS);

    git(tree, 'push', '-q', 'origin', 'HEAD:main');
    expect(rev(work, 'origin/main')).toBe(rev(tree));
  });
});
