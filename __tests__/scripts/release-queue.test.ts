import fs from 'node:fs';
import path from 'node:path';
import { copyScriptWithLocalRequires, makeTempDir, removeDir, runIsolatedCli } from './cli-test-utils';

/**
 * Очередь релиза (`scripts/release-queue.js`) и запрет push/commit не из релизного
 * worktree (`githooks/*`, `scripts/lib/release-owner.sh`). Всё гоняется процессами на
 * временном bare-origin: `imac` и `macbook` — два клона, у каждого свои worktree.
 */

const { findSuitableGit } = require('@/scripts/lib/taskGit');

const GIT: string | null = findSuitableGit().bin;
const describeWithGit = GIT ? describe : describe.skip;
const FILE_LINES = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`);

type Result = { status: number; stdout: string; stderr: string };

let sandbox: string;
let origin: string;
let imac: string;
let macbook: string;
let env: Record<string, string>;

const run = (cwd: string, command: string, args: string[], extra: Record<string, string> = {}): Result =>
  runIsolatedCli(command, args, cwd, { ...env, ...extra });
const git = (cwd: string, ...args: string[]): string => {
  const result = run(cwd, 'git', args);
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
};
const write = (root: string, rel: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
};
const read = (root: string, rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
const queue = (cwd: string, ...args: string[]): Result => run(cwd, process.execPath, ['scripts/release-queue.js', ...args]);
const ok = (result: Result): string => {
  if (result.status !== 0) throw new Error(`exit ${result.status}: ${result.stderr}${result.stdout}`);
  return result.stdout;
};
const gate = (cwd: string, ...args: string[]): Result => run(cwd, process.execPath, ['.claude/hooks/review-gate.mjs', ...args]);
const review = (cwd: string, id: string, ...paths: string[]) =>
  ok(gate(cwd, 'record', '--task', id, '--verdict', 'pass', '--paths', paths.join(',')));
const originRef = (ref: string): string => run(origin, 'git', ['rev-parse', '--verify', '--quiet', ref]).stdout.trim();
const worktree = (clone: string, name: string): string => {
  const dir = path.join(sandbox, `${path.basename(clone)}-${name}`);
  git(clone, 'fetch', '-q', 'origin');
  git(clone, 'worktree', 'add', '-q', '--detach', dir, 'origin/main');
  return dir;
};
const submit = (cwd: string, name: string, id: string, ...extra: string[]) =>
  queue(cwd, 'submit', name, '--tasks', id, '--message', `feat: ${name} (#${id})`, ...extra);

const setup = () => {
  sandbox = fs.realpathSync(makeTempDir('release-queue-'));
  const bin = path.join(sandbox, 'bin');
  fs.mkdirSync(bin);
  // Вместо проверок хуков — запись о том, что их позвали.
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$HOME/npm-calls"\n', { mode: 0o755 });
  fs.symlinkSync(GIT as string, path.join(bin, 'git'));
  env = {
    HOME: sandbox,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@metravel.by',
    GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@metravel.by',
  };
  origin = path.join(sandbox, 'origin.git');
  imac = path.join(sandbox, 'imac');
  macbook = path.join(sandbox, 'macbook');
  git(sandbox, 'init', '-q', '--bare', '-b', 'main', origin);
  git(sandbox, 'init', '-q', '-b', 'main', imac);
  git(imac, 'remote', 'add', 'origin', origin);

  copyScriptWithLocalRequires(imac, 'scripts/release-queue.js');
  for (const file of [
    'scripts/guard-commit-identities.js', 'scripts/commit-identity-allowlist.json', 'scripts/ensure-node-version.js',
    'scripts/lib/select-node.sh', 'scripts/lib/release-owner.sh', 'githooks/pre-commit', 'githooks/pre-push',
    '.claude/hooks/review-gate.mjs', '.claude/hooks/board-tool.mjs',
  ]) write(imac, file, fs.readFileSync(path.join(process.cwd(), file), 'utf8'));
  // Неисполняемый хук git молча пропускает.
  for (const hook of ['pre-commit', 'pre-push']) fs.chmodSync(path.join(imac, 'githooks', hook), 0o755);
  write(imac, '.gitignore', '.codex-temp/\n');
  write(imac, 'src/a.txt', `${FILE_LINES.join('\n')}\n`);
  write(imac, 'src/old.txt', 'old\n');
  write(imac, 'docs/log.md', '# log\n');
  git(imac, 'add', '-A');
  git(imac, 'commit', '-qm', 'initial');
  git(imac, 'push', '-q', 'origin', 'main');
  git(sandbox, 'clone', '-q', origin, macbook);
  for (const clone of [imac, macbook]) git(clone, 'config', 'core.hooksPath', path.join(clone, 'githooks'));
};

describeWithGit('release-queue', () => {
  beforeEach(setup);
  afterEach(() => removeDir(sandbox));

  it('carries reviewed work from a task worktree on one machine to main through the other', () => {
    const task = worktree(imac, 'task');
    write(task, 'src/new.txt', 'new\n');
    write(task, 'src/a.txt', `${FILE_LINES.join('\n')}\nfrom task\n`);
    fs.rmSync(path.join(task, 'src/old.txt'));
    write(task, 'src/stray.txt', 'forgotten\n');
    review(task, '11', 'src/new.txt', 'src/a.txt', 'src/old.txt');
    const before = git(task, 'status', '--porcelain');
    const sent = ok(submit(task, 'card-11', '11'));
    expect(sent).toContain('не переданы: src/stray.txt');
    // Сессия задачи ничего не закоммитила, main не сдвинулся, полный preflight не звали.
    expect(git(task, 'status', '--porcelain')).toBe(before);
    expect(originRef('main')).toBe(git(task, 'rev-parse', 'HEAD'));
    expect(fs.existsSync(path.join(sandbox, 'npm-calls'))).toBe(false);

    const release = worktree(macbook, 'release');
    ok(queue(release, 'claim', '--label', 'macbook'));
    expect(ok(queue(release, 'list'))).toMatch(/релиз ведёт: macbook.*\(это дерево\)[\s\S]*card-11/);
    ok(queue(release, 'take', 'card-11'));
    expect(queue(release, 'done', 'card-11').stderr).toContain('сначала push');
    git(release, 'push', '-q', 'origin', 'HEAD:main');
    expect(read(sandbox, 'npm-calls')).toContain('check:preflight');
    expect(ok(queue(release, 'done', 'card-11'))).toContain('#11');

    expect(originRef('refs/handoff/card-11')).toBe('');
    expect(git(origin, 'show', '--format=', '--name-status', 'main')).toBe('M\tsrc/a.txt\nA\tsrc/new.txt\nD\tsrc/old.txt');
    // Гейт перехода в testing открыт на релизной машине, хотя ревью шло на другой.
    expect(gate(macbook, 'show', '--task', '11').status).toBe(0);
  });

  it('refuses a handoff that differs from what was reviewed', () => {
    const task = worktree(imac, 'task');
    write(task, 'src/a.txt', 'changed\n');
    expect(submit(task, 'x', '12').stderr).toContain('ревью не пройдено');
    review(task, '12', 'src/a.txt');
    write(task, 'src/a.txt', 'changed again\n');
    expect(submit(task, 'x', '12').stderr).toContain('ревью не пройдено (stale)');
    expect(originRef('refs/handoff/x')).toBe('');
  });

  it('refuses to submit from the shared checkout, and never sends secrets', () => {
    write(imac, 'src/a.txt', 'changed\n');
    review(imac, '13', 'src/a.txt');
    expect(submit(imac, 'x', '13').stderr).toContain('общий чекаут');

    const task = worktree(imac, 'task');
    write(task, '.env.prod', 'A=1\n');
    review(task, '13', '.env.prod');
    expect(submit(task, 'x', '13').stderr).toContain('похоже на секрет');
    expect(originRef('refs/handoff/x')).toBe('');
  });

  it('keeps both verdicts valid when two handoffs touch the same file', () => {
    const [first, second] = [worktree(imac, 'first'), worktree(imac, 'second')];
    write(first, 'src/a.txt', `${['top', ...FILE_LINES].join('\n')}\n`);
    write(second, 'src/a.txt', `${[...FILE_LINES, 'bottom'].join('\n')}\n`);
    review(first, '21', 'src/a.txt');
    review(second, '22', 'src/a.txt');
    ok(submit(first, 'first', '21'));
    ok(submit(second, 'second', '22'));

    const release = worktree(imac, 'release');
    ok(queue(release, 'claim', '--label', 'imac'));
    ok(queue(release, 'take', 'first'));
    ok(queue(release, 'take', 'second'));
    git(release, 'push', '-q', 'origin', 'HEAD:main');
    ok(queue(release, 'done', 'first'));
    ok(queue(release, 'done', 'second'));
    expect(gate(imac, 'show', '--task', '21').status).toBe(0);
    expect(gate(imac, 'show', '--task', '22').status).toBe(0);
    expect(git(origin, 'show', 'main:src/a.txt')).toBe(['top', ...FILE_LINES, 'bottom'].join('\n'));
  });

  it('does not lose a version submitted between take and done', () => {
    const task = worktree(imac, 'task');
    write(task, 'src/new.txt', 'v1\n');
    review(task, '31', 'src/new.txt');
    ok(submit(task, 'card', '31'));
    const release = worktree(imac, 'release');
    ok(queue(release, 'claim', '--label', 'imac'));
    ok(queue(release, 'take', 'card'));

    write(task, 'src/new.txt', 'v2\n');
    review(task, '31', 'src/new.txt');
    expect(submit(task, 'card', '31').stderr).toContain('уже в очереди');
    ok(submit(task, 'card', '31', '--replace'));
    git(release, 'push', '-q', 'origin', 'HEAD:main');
    expect(queue(release, 'done', 'card').stderr).toContain('в main нет');
    expect(git(origin, 'show', 'refs/handoff/card:src/new.txt')).toBe('v2');
  });

  it('leaves the release tree untouched on a code conflict and lets documents be merged by hand', () => {
    const [first, second] = [worktree(imac, 'first'), worktree(imac, 'second')];
    for (const [dir, id] of [[first, '41'], [second, '42']]) {
      write(dir, 'src/old.txt', `${id}\n`);
      write(dir, 'docs/log.md', `# log\n${id}\n`);
      review(dir, id, 'src/old.txt');
      ok(submit(dir, `code-${id}`, id));
      write(dir, 'paths', 'docs/log.md\n');
      ok(queue(dir, 'submit', `docs-${id}`, '--no-task', '--paths-file', 'paths', '--message', `docs: ${id}`));
    }
    const release = worktree(imac, 'release');
    ok(queue(release, 'claim', '--label', 'imac'));
    ok(queue(release, 'take', 'code-41'));
    const head = git(release, 'rev-parse', 'HEAD');
    expect(queue(release, 'take', 'code-42', '--resolve').stderr).toContain('src/old.txt');
    expect(git(release, 'rev-parse', 'HEAD')).toBe(head);
    expect(git(release, 'status', '--porcelain')).toBe('');

    ok(queue(release, 'take', 'docs-41'));
    expect(queue(release, 'take', 'docs-42').stderr).toContain('--resolve');
    ok(queue(release, 'take', 'docs-42', '--resolve'));
    write(release, 'docs/log.md', '# log\n41\n42\n');
    git(release, 'add', 'docs/log.md');
    git(release, '-c', 'core.editor=true', 'cherry-pick', '--continue');
    git(release, 'push', '-q', 'origin', 'HEAD:main');
    ok(queue(release, 'done', 'docs-42'));
  });

  describe('while a release owner exists', () => {
    it('lets only the release worktree push to main, even past an old worktree hook and SKIP_PREFLIGHT', () => {
      const old = worktree(imac, 'old');
      write(old, 'githooks/pre-push', '#!/bin/sh\ncat > /dev/null\nexit 0\n');
      fs.chmodSync(path.join(old, 'githooks/pre-push'), 0o755);
      write(old, 'src/new.txt', 'x\n');
      git(old, 'add', '-A');
      git(old, 'commit', '-qm', 'draft in own worktree is allowed');
      const release = worktree(macbook, 'release');
      ok(queue(release, 'claim', '--label', 'macbook'));

      const main = originRef('main');
      const push = run(old, 'git', ['push', '-q', 'origin', 'HEAD:main'], { SKIP_PREFLIGHT: '1' });
      expect(push.status).not.toBe(0);
      expect(push.stderr).toContain('release-queue.js submit');
      expect(originRef('main')).toBe(main);

      write(imac, 'src/a.txt', 'x\n');
      expect(run(imac, 'git', ['commit', '-qam', 'on main']).stderr).toContain('commit на main');

      ok(queue(release, 'release'));
      git(old, 'push', '-q', 'origin', 'HEAD:main');
      expect(originRef('main')).toBe(git(old, 'rev-parse', 'HEAD'));
    });

    it('has one owner at a time and hands the role over only on purpose', () => {
      const [first, second] = [worktree(imac, 'release'), worktree(macbook, 'release')];
      ok(queue(first, 'claim', '--label', 'imac'));
      expect(queue(second, 'claim', '--label', 'macbook').stderr).toContain('уже ведёт');
      expect(queue(second, 'take', 'any').stderr).toContain('другое рабочее дерево');
      ok(queue(second, 'claim', '--label', 'macbook', '--takeover'));
      expect(queue(first, 'release').status).toBe(1);
      expect(run(first, 'git', ['push', '-q', 'origin', 'HEAD:main']).status === 0
        && originRef('main') !== git(first, 'rev-parse', 'HEAD')).toBe(false);
    });

    const physicalEmptyTree = (cwd: string) => {
      const oid = git(cwd, 'hash-object', '-t', 'tree', '--stdin');
      const loose = git(cwd, 'rev-parse', '--path-format=absolute', '--git-path', `objects/${oid.slice(0, 2)}/${oid.slice(2)}`);
      const physical = () => git(cwd, '--no-replace-objects', 'cat-file', '--batch-all-objects', '--unordered', '--batch-check=%(objectname)').split('\n').includes(oid);
      return { oid, loose, physical };
    };

    it('reuses the verified loose empty tree without refreshing its metadata for claim or busy', () => {
      const release = worktree(imac, 'release');
      const { oid, loose, physical } = physicalEmptyTree(release);
      expect(git(release, 'mktree')).toBe(oid);
      expect(physical()).toBe(true);
      fs.utimesSync(loose, new Date('2001-01-01T00:00:00Z'), new Date('2001-01-01T00:00:00Z'));
      const snapshot = () => {
        const s = fs.lstatSync(loose, { bigint: true });
        return { dev: s.dev, ino: s.ino, mode: s.mode, uid: s.uid, gid: s.gid, nlink: s.nlink, size: s.size, mtime: s.mtimeNs, ctime: s.ctimeNs, bytes: fs.readFileSync(loose) };
      };
      const before = snapshot();
      ok(queue(release, 'claim', '--label', 'imac'));
      expect(git(release, 'rev-parse', 'refs/worktree/release-owner^{tree}')).toBe(oid);
      expect(snapshot()).toEqual(before);
      ok(queue(release, 'busy', '--message', 'fixture deploy'));
      expect(git(release, 'rev-parse', 'refs/worktree/release-busy^{tree}')).toBe(oid);
      expect(snapshot()).toEqual(before);
      ok(queue(release, 'idle'));
      ok(queue(release, 'release'));
    });

    it('creates the empty tree normally if it is physically missing', () => {
      const { oid, loose, physical } = physicalEmptyTree(imac);
      if (fs.existsSync(loose)) fs.unlinkSync(loose);
      expect(physical()).toBe(false);
      // Git can report a virtual empty tree despite physical absence.
      expect(git(imac, 'cat-file', '-t', oid)).toBe('tree');
      ok(queue(imac, 'busy', '--message', 'fixture deploy'));
      expect(physical()).toBe(true);
      expect(fs.lstatSync(loose).isFile()).toBe(true);
      expect(git(imac, 'rev-parse', 'refs/worktree/release-busy^{tree}')).toBe(oid);
      ok(queue(imac, 'idle'));
    });

    it('reuses a packed empty tree without recreating a loose object', () => {
      const { oid, loose, physical } = physicalEmptyTree(imac);
      ok(queue(imac, 'busy', '--message', 'first fixture deploy'));
      git(imac, 'update-ref', 'refs/fixture/keep-marker', 'refs/worktree/release-busy');
      ok(queue(imac, 'idle'));
      git(imac, 'repack', '-a', '-d');
      expect(physical()).toBe(true);
      expect(fs.existsSync(loose)).toBe(false);
      ok(queue(imac, 'busy', '--message', 'second fixture deploy'));
      expect(git(imac, 'rev-parse', 'refs/worktree/release-busy^{tree}')).toBe(oid);
      expect(fs.existsSync(loose)).toBe(false);
      ok(queue(imac, 'idle'));
    });

    it('refuses a corrupt physical empty tree instead of masking it with the virtual tree', () => {
      const { oid, loose } = physicalEmptyTree(imac);
      expect(git(imac, 'mktree')).toBe(oid);
      fs.chmodSync(loose, 0o600);
      const valid = fs.readFileSync(loose);
      for (const invalid of [Buffer.from('invalid compressed tree'), Buffer.concat([valid, Buffer.from('trailing')])]) {
        fs.writeFileSync(loose, invalid);
        expect(queue(imac, 'busy', '--message', 'fixture deploy').status).not.toBe(0);
        expect(fs.readFileSync(loose)).toEqual(invalid);
        expect(originRef('refs/release/busy')).toBe('');
      }
    });

    it('lets one machine keep production busy while the other one sees it and waits', () => {
      ok(queue(imac, 'busy', '--message', 'выкат бэкенда'));
      expect(ok(queue(macbook, 'list'))).toMatch(/прод занят: выкат бэкенда, с \d/);
      expect(queue(macbook, 'busy', '--message', 'выкат web').stderr).toContain('прод занят: выкат бэкенда');
      expect(queue(macbook, 'idle').status).toBe(1);
      const held = originRef('refs/release/busy');

      // Ждущая машина занимает прод сама, как только первая его освободила.
      const waited = run(macbook, 'sh', ['-c',
        `node scripts/release-queue.js busy --wait --message "выкат web" > waited.log 2>&1 & pid=$!
         while ! grep -q "жду, прод занят" waited.log; do kill -0 $pid || exit 9; sleep 0.2; done
         (cd "${imac}" && node scripts/release-queue.js idle) && wait $pid`], { RELEASE_BUSY_POLL_MS: '200' });
      expect(waited.status).toBe(0);
      expect(originRef('refs/release/busy')).not.toBe(held);
      expect(ok(queue(imac, 'list'))).toContain('прод занят: выкат web');

      // Оборванную операцию снимают только явно.
      ok(queue(imac, 'idle', '--takeover'));
      expect(originRef('refs/release/busy')).toBe('');
      ok(queue(macbook, 'idle'));
    });

    it('drops a returned handoff only for the owner and never one already in the batch', () => {
      const task = worktree(imac, 'task');
      write(task, 'src/a.txt', 'changed\n');
      review(task, '31', 'src/a.txt');
      ok(submit(task, 'returned', '31'));
      // Общий чекаут не может стать релизным: запрет не действовал бы на его сессии.
      expect(queue(imac, 'claim', '--label', 'imac').status).toBe(1);
      const release = worktree(macbook, 'release');
      ok(queue(release, 'claim', '--label', 'macbook'));
      expect(queue(task, 'drop', 'returned').status).toBe(1);

      ok(queue(release, 'take', 'returned'));
      expect(queue(release, 'drop', 'returned').stderr).toContain('уже лежит в текущей пачке');
      git(release, 'reset', '-q', '--hard', 'origin/main');
      ok(queue(release, 'drop', 'returned'));
      expect(originRef('refs/handoff/returned')).toBe('');
      expect(ok(queue(release, 'list'))).toContain('очередь пуста');
    });

    it('counts production as busy when the answer to its own push was lost', () => {
      // Push доходит до origin, а клиент получает ошибку связи.
      const real = path.join(sandbox, 'bin', 'git');
      const flaky = path.join(sandbox, 'flaky');
      fs.mkdirSync(flaky);
      fs.writeFileSync(path.join(flaky, 'git'), `#!/bin/sh\n"${real}" "$@" || exit $?\n[ "$1" != push ] || { echo "connection lost" >&2; exit 128; }\n`, { mode: 0o755 });
      const lost = run(imac, process.execPath, ['scripts/release-queue.js', 'busy', '--message', 'выкат'], { PATH: `${flaky}${path.delimiter}${env.PATH}` });
      expect(lost.status).toBe(0);
      ok(queue(imac, 'idle'));
      expect(originRef('refs/release/busy')).toBe('');
    });

    it('takes unreviewed work without a card only for documents and shows who reviewed the rest', () => {
      const task = worktree(imac, 'task');
      write(task, 'docs/log.md', '# log\nentry\n');
      write(task, 'src/a.txt', 'changed\n');
      const send = (name: string, paths: string, ...extra: string[]) => {
        write(sandbox, 'list', paths);
        return queue(task, 'submit', name, '--no-task', '--paths-file', path.join(sandbox, 'list'), '--message', `docs: ${name}`, ...extra);
      };
      expect(send('code', 'src/a.txt\n').stderr).toContain('--reviewer');
      expect(send('typo', 'docs/log.md\ndocs/lgo.md\n').stderr).toContain('docs/lgo.md нет ни в дереве');
      const leaked = queue(task, 'busy', '--message', `key AKIA${'IOSFODNN7ABCDEFG'}`);
      expect(leaked.stderr).toContain('похоже на секрет');
      expect(git(origin, 'for-each-ref', 'refs/handoff', 'refs/release')).toBe('');

      write(task, 'docs/new.md', '# new\n');
      ok(send('log', `docs/log.md\n${path.join(task, 'docs/new.md')}\n`));
      ok(send('code', 'src/a.txt\n', '--reviewer', 'review-auditor'));
      const listed = ok(queue(macbook, 'list'));
      expect(listed).toMatch(/log .*\[без ревью, только docs\]/);
      expect(listed).toMatch(/code .*\[ревью: review-auditor\]/);
    });

    it('stops an outdated deploy wrapper in build-prod.sh of the released revision', () => {
      const source = fs.readFileSync(path.join(process.cwd(), 'build-prod.sh'), 'utf8');
      const gateFunction = source.match(/^assert_deployable_source\(\) \{[\s\S]*?^\}/m)?.[0] as string;
      const release = worktree(macbook, 'release');
      ok(queue(release, 'claim', '--label', 'macbook'));
      const old = worktree(imac, 'old');
      const build = (cwd: string, deploying: string, extra: Record<string, string> = {}) => {
        write(cwd, 'gate.sh', `${gateFunction}\nassert_deployable_source prod 0 ${deploying}\n`);
        write(cwd, 'scripts/gate.js', '');
        return run(cwd, 'bash', ['gate.sh'], { METRAVEL_SOURCE_GATE_JS: 'scripts/gate.js', ...extra });
      };
      expect(build(old, '1').stderr).toContain('делает только релизная сессия');
      expect(build(old, '1').status).not.toBe(0);
      expect(build(old, '0').status).toBe(0);
      expect(build(old, '1', { MT_RELEASE_OWNER_CHECKED: '1' }).status).toBe(0);
      expect(build(release, '1').status).toBe(0);
    });

    it('refuses the push when origin cannot say who the owner is', () => {
      const helper = path.join(imac, 'scripts/lib/release-owner.sh');
      const check = (remote: string) => run(imac, 'sh', ['-c', `. "${helper}"; metravel_require_release_owner "${remote}" . push`]);
      expect(check(path.join(sandbox, 'absent.git')).stderr).toContain('origin не ответил');
      expect(check(path.join(sandbox, 'absent.git')).status).toBe(1);
      expect(check('origin').status).toBe(0);
    });
  });
});
