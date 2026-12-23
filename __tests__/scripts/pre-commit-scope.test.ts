import fs from 'fs';
import path from 'path';
import { runCli, writeTextFile, removeDir } from './cli-test-utils';

const repositoryRoot = process.cwd();
const hook = path.join(repositoryRoot, 'githooks/pre-commit');
const resolver = path.join(repositoryRoot, 'scripts/run-local-selective-checks.js');
// `git rev-parse --local-env-vars`, read once outside any hook.
const LOCAL_GIT_VARIABLES = runCli('git', ['rev-parse', '--local-env-vars']).stdout.split('\n').filter(Boolean);
const fastRunner = path.join(repositoryRoot, 'scripts/run-fast-scope-checks.js');

describe('pre-commit scope isolation', () => {
  let fixture: string;

  const git = (...args: string[]) => {
    const result = runCli('git', args, { cwd: fixture });
    expect(result.status).toBe(0);
    return result;
  };

  const runHook = (exitCode = 0, runFast = false) => runCli('sh', [hook], {
    cwd: fixture,
    env: {
      PATH: `${path.join(fixture, 'bin')}${path.delimiter}${process.env.PATH}`,
      HOOK_TEST_EXIT_CODE: String(exitCode),
      HOOK_TEST_RUN_FAST: String(runFast),
    },
  });

  const invocation = () => JSON.parse(fs.readFileSync(path.join(fixture, 'invocation.json'), 'utf8'));
  const expectCleanup = () => expect(fs.readdirSync(path.join(fixture, '.codex-temp/ops'))).toEqual([]);

  beforeEach(() => {
    // Keep fixture repositories and hook manifests inside ignored workspace storage.
    const parent = path.join(repositoryRoot, '.codex-temp/ops');
    fs.mkdirSync(parent, { recursive: true });
    fixture = path.join(parent, `pre-commit-test-${process.pid}-${Math.random().toString(16).slice(2)}`);
    fs.mkdirSync(fixture);
    // Exercise the new main-branch ownership guard regardless of the host's
    // init.defaultBranch. A local bare remote makes the free/occupied release
    // state deterministic, without any access to a real origin.
    git('init', '-q', '--initial-branch=main');
    const remote = path.join(fixture, '.git/release-origin.git');
    git('init', '--bare', '-q', remote);
    git('remote', 'add', 'origin', remote);
    git('config', 'user.name', 'Hook fixture');
    git('config', 'user.email', 'hook@example.invalid');
    writeTextFile(path.join(fixture, '.gitignore'), '.codex-temp/\nbin/\nhooks/\nprobe/\nscripts/\ninvocation.json\n');
    writeTextFile(path.join(fixture, 'eslint.config.js'), 'module.exports = [{ignores: []}];\n');
    for (const file of ['owned.ts', 'foreign.ts', 'deleted.ts', 'old name.ts']) {
      writeTextFile(path.join(fixture, file), 'before\n');
    }
    git('add', '.');
    git('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'fixture baseline');

    // Observe the real hook command and use the production manifest resolver.
    // The standard check:fast runner owns selective checks and global guards.
    writeTextFile(path.join(fixture, 'bin/npm'), `#!/bin/sh
# #3861: a check that builds its own temporary repository, as guard tests do.
if [ -n "\${HOOK_TEST_PROBE_REPO:-}" ] && [ "$2" = "check:fast" ]; then
  ( mkdir -p "$HOOK_TEST_PROBE_REPO" && cd "$HOOK_TEST_PROBE_REPO" && git init -q \\
    && git config user.name 'Probe check' && echo probe > probe.txt && git add probe.txt ) || exit 1
fi
exec "${process.execPath}" "$0.js" "$@"
`);
    fs.chmodSync(path.join(fixture, 'bin/npm'), 0o755);
    writeTextFile(path.join(fixture, 'bin/npm.js'), `
const fs = require('fs');
const {resolveChangedFilesInput} = require(${JSON.stringify(resolver)});
const args = process.argv.slice(2);
if (args[1] !== 'check:fast') {
  fs.appendFileSync('guards.jsonl', JSON.stringify(args) + '\\n');
  process.exit(0);
}
const manifest = args[args.indexOf('--changed-files-file') + 1];
// #3861: what a check started by the hook inherits from git.
const gitVariables = ${JSON.stringify(LOCAL_GIT_VARIABLES)}.filter((name) => name in process.env);
fs.writeFileSync('invocation.json', JSON.stringify({args, manifest, gitVariables, input: resolveChangedFilesInput({changedFilesFile: manifest})}));
if (process.env.HOOK_TEST_RUN_FAST === 'true') {
  const child = require('child_process').spawn(process.execPath, [${JSON.stringify(fastRunner)}, ...args.slice(3)], {stdio: 'inherit'});
  child.on('exit', (code) => process.exit(code === null ? 1 : code));
} else {
  process.exit(Number(process.env.HOOK_TEST_EXIT_CODE));
}
`);
  });

  afterEach(() => removeDir(fixture));

  it('runs check:fast with staged paths, excluding foreign unstaged and untracked edits', () => {
    writeTextFile(path.join(fixture, 'owned.ts'), 'staged\n');
    git('add', 'owned.ts');
    writeTextFile(path.join(fixture, 'foreign.ts'), 'unfinished\n');
    writeTextFile(path.join(fixture, 'untracked.ts'), 'unfinished\n');

    expect(runHook().status).toBe(0);
    const observed = invocation();
    expect(observed.args).toEqual(['run', 'check:fast', '--', '--changed-files-file', observed.manifest]);
    expect(observed.input).toEqual({ source: 'file', files: ['owned.ts'] });
    expect(observed.manifest).toMatch(/^\.codex-temp\/ops\/pre-commit\.[^/]+\/changed-files\.txt$/);
    expectCleanup();
  });

  it('preserves deletions and both rename paths along with spaces and Unicode', () => {
    git('rm', 'deleted.ts');
    git('mv', 'old name.ts', 'новое name.ts');
    expect(runHook().status).toBe(0);
    expect(invocation().input.files).toEqual(['deleted.ts', 'old name.ts', 'новое name.ts']);
    expectCleanup();
  });

  it('propagates check failures and removes the manifest', () => {
    writeTextFile(path.join(fixture, 'owned.ts'), 'staged\n');
    git('add', 'owned.ts');
    expect(runHook(7).status).toBe(7);
    expect(invocation().input.files).toEqual(['owned.ts']);
    expectCleanup();
  });

  it('still invokes the standard guard runner with an empty index scope', () => {
    writeTextFile(path.join(fixture, 'foreign.ts'), 'unfinished\n');
    fs.symlinkSync(path.join(repositoryRoot, 'scripts'), path.join(fixture, 'scripts'), 'dir');
    expect(runHook(0, true).status).toBe(0);
    expect(invocation().args.slice(0, 2)).toEqual(['run', 'check:fast']);
    expect(invocation().input).toEqual({ source: 'file', files: [] });
    const guards = fs.readFileSync(path.join(fixture, 'guards.jsonl'), 'utf8').trim()
      .split('\n').map((line) => JSON.parse(line)[1]);
    expect(guards).toEqual(expect.arrayContaining([
      'guard:root-scratch-artifacts', 'guard:external-links', 'guard:type-debt',
    ]));
    expectCleanup();
  });

  it('fails closed and cleans up when Git cannot enumerate the index', () => {
    fs.writeFileSync(path.join(fixture, '.git/index'), 'corrupt index');
    const result = runHook();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('index');
    expect(fs.existsSync(path.join(fixture, 'invocation.json'))).toBe(false);
    expectCleanup();
  });

  // #3861: through a real `git commit` the hook receives GIT_INDEX_FILE (a
  // temporary index for `-a` and `-- <paths>`) and, in a linked checkout,
  // GIT_DIR. Scope must still come from that index; checks must not inherit it.
  describe('real git commit', () => {
    const commitThroughHook = (cwd: string, ...args: string[]) => {
      fs.mkdirSync(path.join(fixture, 'hooks'), { recursive: true });
      fs.copyFileSync(hook, path.join(fixture, 'hooks/pre-commit'));
      fs.chmodSync(path.join(fixture, 'hooks/pre-commit'), 0o755);
      // The hook checks release ownership on main, then selects Node 22
      // through its real neighboring helpers, as in githooks/.
      for (const file of ['scripts/lib/release-owner.sh', 'scripts/lib/select-node.sh', 'scripts/ensure-node-version.js']) {
        fs.mkdirSync(path.dirname(path.join(fixture, file)), { recursive: true });
        fs.copyFileSync(path.join(repositoryRoot, file), path.join(fixture, file));
      }
      return runCli('git', ['-c', `core.hooksPath=${path.join(fixture, 'hooks')}`, 'commit', '-q', ...args], {
        cwd,
        env: {
          PATH: `${path.join(fixture, 'bin')}${path.delimiter}${process.env.PATH}`,
          HOOK_TEST_EXIT_CODE: '0',
          HOOK_TEST_RUN_FAST: 'false',
          HOOK_TEST_PROBE_REPO: path.join(cwd, 'probe'),
        },
      });
    };
    const committedFiles = (cwd: string) =>
      runCli('git', ['show', '--name-only', '--format=', 'HEAD'], { cwd }).stdout.split('\n').filter(Boolean);
    const observedIn = (cwd: string) => JSON.parse(fs.readFileSync(path.join(cwd, 'invocation.json'), 'utf8'));

    it('checks exactly the paths of a partial commit and hides the temporary index from them', () => {
      writeTextFile(path.join(fixture, 'owned.ts'), 'partial\n');
      writeTextFile(path.join(fixture, 'foreign.ts'), 'staged by another session\n');
      git('add', 'foreign.ts');

      const result = commitThroughHook(fixture, '-m', 'partial', '--', 'owned.ts');
      expect(result.status).toBe(0);
      const observed = observedIn(fixture);
      expect(observed.input).toEqual({ source: 'file', files: ['owned.ts'] });
      expect(observed.gitVariables).toEqual([]);
      // The probe repository's `git add` stayed in the probe: nothing leaked into the commit.
      expect(committedFiles(fixture)).toEqual(['owned.ts']);
      expect(git('diff', '--cached', '--name-only').stdout.trim()).toBe('foreign.ts');
      expectCleanup();
    });

    it('checks every tracked change of `commit -a` and hides the temporary index from them', () => {
      writeTextFile(path.join(fixture, 'owned.ts'), 'all\n');
      writeTextFile(path.join(fixture, 'foreign.ts'), 'all\n');
      writeTextFile(path.join(fixture, 'untracked.ts'), 'not part of -a\n');

      const result = commitThroughHook(fixture, '-a', '-m', 'all');
      expect(result.status).toBe(0);
      const observed = observedIn(fixture);
      expect(observed.input).toEqual({ source: 'file', files: ['foreign.ts', 'owned.ts'] });
      expect(observed.gitVariables).toEqual([]);
      expect(committedFiles(fixture)).toEqual(['foreign.ts', 'owned.ts']);
      expectCleanup();
    });

    it('refuses a main-branch commit while another worktree owns the local synthetic release remote', () => {
      // Only a fixture-local bare repository is configured as origin.
      git('-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'HEAD:refs/release/owner');
      const before = git('rev-parse', 'HEAD').stdout.trim();
      writeTextFile(path.join(fixture, 'owned.ts'), 'blocked by release owner\n');

      const result = commitThroughHook(fixture, '-m', 'must not commit', '--', 'owned.ts');
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('commit на main делает только релизная сессия');
      expect(git('rev-parse', 'HEAD').stdout.trim()).toBe(before);
      expect(fs.existsSync(path.join(fixture, 'invocation.json'))).toBe(false);
    });

    it('keeps GIT_DIR of a linked checkout away from checks and the live repository config', () => {
      const linked = `${fixture}-linked`;
      git('worktree', 'add', '-q', '--detach', linked);
      try {
        writeTextFile(path.join(linked, 'owned.ts'), 'linked\n');
        expect(runCli('git', ['add', 'owned.ts'], { cwd: linked }).status).toBe(0);

        const result = commitThroughHook(linked, '-m', 'linked');
        expect(result.status).toBe(0);
        const observed = observedIn(linked);
        expect(observed.input).toEqual({ source: 'file', files: ['owned.ts'] });
        expect(observed.gitVariables).toEqual([]);
        expect(committedFiles(linked)).toEqual(['owned.ts']);
        // A leaked GIT_DIR would have turned the probe's `git init`/`git config` into writes here.
        expect(git('config', '--get', 'user.name').stdout.trim()).toBe('Hook fixture');
        expect(fs.readdirSync(path.join(linked, '.codex-temp/ops'))).toEqual([]);
      } finally {
        runCli('git', ['worktree', 'remove', '--force', linked], { cwd: fixture });
        removeDir(linked);
      }
    });
  });

  it.each(['ambiguous\nname.ts', 'ambiguous\rname.ts', ' leading.ts', 'trailing.ts '])(
    'fails closed and cleans up for an unrepresentable indexed name: %j', filename => {
      writeTextFile(path.join(fixture, filename), 'staged\n');
      git('add', filename);
      const result = runHook();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('staged filename cannot be represented');
      expect(fs.existsSync(path.join(fixture, 'invocation.json'))).toBe(false);
      expectCleanup();
    },
  );
});
