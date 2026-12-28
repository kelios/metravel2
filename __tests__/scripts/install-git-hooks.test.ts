const path = require('path')
const {
  ROOT,
  GIT_DIR,
  HOOKS_DIR,
  ensureGitRepository,
  ensureHooksDir,
} = require('@/scripts/install-git-hooks')

describe('install-git-hooks', () => {
  it('resolves paths from repository root', () => {
    expect(ROOT).toBe(process.cwd())
    expect(GIT_DIR).toBe(path.join(process.cwd(), '.git'))
    expect(HOOKS_DIR).toBe(path.join(process.cwd(), 'githooks'))
  })

  it('validates repository and tracked hooks directory presence', () => {
    expect(() => ensureGitRepository()).not.toThrow()
    expect(() => ensureHooksDir()).not.toThrow()
  })
})

// Хук pre-push в настоящих git-репозиториях во временном каталоге. Вместо npm —
// заглушка: она записывает аргументы `check:preflight` и содержимое файла scope.
describe('pre-push', () => {
  const fs = require('node:fs')
  const { runIsolatedCli, makeTempDir, removeDir } = require('./cli-test-utils')

  const setupFixture = () => {
    const scratch = makeTempDir('pre-push fixture ')
    const repo = path.join(scratch, 'repo')
    const remote = path.join(scratch, 'origin.git')
    const bin = path.join(scratch, 'bin')
    // Start each fixture Git process with only the paths this POSIX hook needs; HOME is the scratch dir.
    const fixtureEnv = { HOME: scratch, PATH: `${bin}${path.delimiter}${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: '1' }
    const git = (...args: string[]) => {
      const result = runIsolatedCli('git', args, scratch, fixtureEnv)
      if (result.status !== 0) throw new Error(result.stderr)
      return result.stdout.trim()
    }
    const commitFile = (dir: string, file: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
      fs.writeFileSync(path.join(dir, file), `${file}\n`)
      git('-C', dir, 'add', file)
      git('-C', dir, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', file)
    }
    const read = (name: string) => fs.readFileSync(path.join(scratch, name), 'utf8')
    const observedArgs = () => read('observed-args').trim().split('\n')
    const observedScope = () => read('observed-scope').split('\n').filter(Boolean).sort()

    fs.mkdirSync(bin)
    fs.writeFileSync(path.join(bin, 'npm'), [
      '#!/bin/sh', 'set -eu', 'test -z "${GIT_DIR+x}${GIT_WORK_TREE+x}${GIT_INDEX_FILE+x}"',
      'git rev-parse --show-toplevel > "$HOME/observed-root"',
      'printf "%s\\n" "$@" > "$HOME/observed-args"',
      ': > "$HOME/observed-scope"',
      'printf "%s\\n" "${MT_PRE_PUSH_REQUIRED:-}" > "$HOME/observed-required"',
      'printf "%s\\n" "${MT_PRE_PUSH_RANGES:-}" > "$HOME/observed-ranges"',
      'while [ "$#" -gt 0 ]; do',
      '  if [ "$1" = "--changed-files-file" ]; then cat "$2" > "$HOME/observed-scope"; fi',
      '  shift',
      'done',
      'git init --bare -q "$HOME/test-origin.git"',
    ].join('\n') + '\n', { mode: 0o755 })
    git('init', '--bare', '-q', remote)
    git('init', '-q', '-b', 'main', repo)
    git('-C', repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-qm', 'fixture')
    git('-C', repo, 'remote', 'add', 'origin', remote)
    git('-C', repo, 'push', '-qu', 'origin', 'main')
    return { scratch, repo, remote, fixtureEnv, git, commitFile, read, observedArgs, observedScope }
  }

  it('runs checks in the linked checkout without leaking its Git directory into fixtures', () => {
    const fixture = setupFixture()
    const { scratch, repo, git } = fixture
    const linked = path.join(scratch, 'linked')
    try {
      git('-C', repo, 'worktree', 'add', '-q', '--track', '-b', 'delivery', linked, 'origin/main')
      git('-C', linked, 'config', 'core.hooksPath', HOOKS_DIR)
      fixture.commitFile(linked, 'components/Delivery.tsx')
      git('-C', linked, 'push', '-q', 'origin', 'HEAD:refs/heads/delivery')
      expect(fixture.read('observed-root').trim()).toBe(fs.realpathSync(linked))
      // Новый ref на remote: база — origin/main, scope — коммит ветки сверх неё.
      expect(fixture.observedArgs().slice(0, 4)).toEqual(['run', 'check:preflight', '--', '--changed-files-file'])
      expect(fixture.observedScope()).toEqual(['components/Delivery.tsx'])
      expect(fixture.read('observed-required').trim()).toBe('1')
      expect(fixture.read('observed-ranges').trim()).toBe('0'.repeat(40) + ' ' + git('-C', linked, 'rev-parse', 'origin/main') + ' ' + git('-C', linked, 'rev-parse', 'HEAD'))

      expect(git('-C', linked, 'rev-parse', '--is-inside-work-tree')).toBe('true')
      expect(git('-C', path.join(scratch, 'test-origin.git'), 'rev-parse', '--is-bare-repository')).toBe('true')
    } finally {
      removeDir(scratch)
    }
  })

  it('does not replace a missing advertised remote commit with origin/main', () => {
    const fixture = setupFixture()
    const { scratch, repo, remote, git, commitFile, fixtureEnv } = fixture
    try {
      const other = path.join(scratch, 'other')
      git('clone', '-q', '-b', 'main', remote, other)
      commitFile(other, 'docs/remote-only.md')
      git('-C', other, 'push', '-q', 'origin', 'HEAD:refs/heads/delivery')
      commitFile(repo, 'docs/local-only.md')
      // Install only after the fixture commit: its pre-commit would otherwise
      // invoke the npm observer before we test the rejected pre-push.
      git('-C', repo, 'config', 'core.hooksPath', HOOKS_DIR)
      expect(fs.existsSync(path.join(scratch, 'observed-args'))).toBe(false)
      const advertised = git('--git-dir', remote, 'rev-parse', 'delivery')
      expect(() => git('-C', repo, 'cat-file', '-e', advertised + '^{commit}')).toThrow()
      const result = runIsolatedCli('git', ['-C', repo, 'push', '--force', 'origin', 'HEAD:refs/heads/delivery'], scratch, fixtureEnv)
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('advertised remote commit')
      expect(fs.existsSync(path.join(scratch, 'observed-args'))).toBe(false)
      expect(git('--git-dir', remote, 'rev-parse', 'delivery')).toBe(advertised)
    } finally { removeDir(scratch) }
  })

  // Регрессия 21.12.2026: `git push origin HEAD:main` из worktree-ветки `claude/*`
  // без upstream проверял working tree — при чистом дереве `changed-files=0`, и
  // коммит `43ecd1bc5` ушёл в main без связанных тестов.
  it('checks the pushed commits on `git push origin HEAD:main` from a branch without upstream', () => {
    const fixture = setupFixture()
    const { scratch, repo, remote, git } = fixture
    const linked = path.join(scratch, 'session')
    try {
      // Чужой коммит уже в origin/main: он не должен попасть в scope.
      fixture.commitFile(repo, 'docs/already-pushed.md')
      git('-C', repo, 'push', '-q', 'origin', 'main')
      git('-C', repo, 'worktree', 'add', '-q', '--no-track', '-b', 'claude/session', linked, 'origin/main')
      git('-C', linked, 'config', 'core.hooksPath', HOOKS_DIR)
      fixture.commitFile(linked, 'githooks/example-hook')
      fixture.commitFile(linked, 'scripts/example.js')
      expect(() => git('-C', linked, 'rev-parse', '--abbrev-ref', '@{u}')).toThrow()
      git('-C', linked, 'push', '-q', 'origin', 'HEAD:main')
      expect(fixture.observedArgs().slice(0, 4)).toEqual(['run', 'check:preflight', '--', '--changed-files-file'])
      expect(fixture.observedScope()).toEqual(['githooks/example-hook', 'scripts/example.js'])
      expect(git('--git-dir', remote, 'rev-parse', 'main')).toBe(git('-C', linked, 'rev-parse', 'HEAD'))
    } finally {
      removeDir(scratch)
    }
  })

  // Регрессия 21.12.2026: Claude Desktop пишет в config.worktree абсолютный
  // core.hooksPath основного чекаута, и `ba2735838` из worktree проверил старый
  // pre-push основного чекаута. Хук из каталога core.hooksPath передаёт запуск
  // хуку дерева, где вызван git: здесь «основной чекаут» несёт настоящие хуки,
  // а worktree — изменённые, и исполниться должны изменённые.
  describe('hook of the worktree git runs in', () => {
    const setupMainCheckout = () => {
      const fixture = setupFixture()
      const { scratch, repo, git } = fixture
      const repoRoot = path.resolve(HOOKS_DIR, '..')
      const files = ['githooks/pre-commit', 'githooks/pre-push', 'scripts/lib/select-node.sh', 'scripts/lib/release-owner.sh', 'scripts/ensure-node-version.js']
      for (const file of files) {
        fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true })
        fs.copyFileSync(path.join(repoRoot, file), path.join(repo, file))
      }
      git('-C', repo, 'add', ...files)
      git('-C', repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'hooks')
      git('-C', repo, 'push', '-q', '--no-verify', 'origin', 'main')
      // Как у harness: абсолютный путь к хукам основного чекаута в config.worktree.
      const mainHooks = path.join(repo, 'githooks')
      git('-C', repo, 'config', 'extensions.worktreeConfig', 'true')
      git('-C', repo, 'config', '--worktree', 'core.hooksPath', mainHooks)
      const linked = path.join(scratch, 'session')
      git('-C', repo, 'worktree', 'add', '-q', '--no-track', '-b', 'claude/session', linked, 'origin/main')
      git('-C', linked, 'config', '--worktree', 'core.hooksPath', mainHooks)
      // Изменённые хуки worktree: записывают свой путь, аргументы и stdin.
      const marker = (name: string, exitCode = 0) => fs.writeFileSync(path.join(linked, 'githooks', name), [
        '#!/bin/sh',
        `{ printf '%s\\n' "$0" "$@"; cat; } > "$HOME/tree-${name}"`,
        `exit ${exitCode}`,
      ].join('\n') + '\n')
      return { ...fixture, linked, mainHooks, marker }
    }

    it('runs the worktree pre-commit and pre-push instead of the main checkout hooks', () => {
      const fixture = setupMainCheckout()
      const { scratch, remote, linked, mainHooks, git, marker } = fixture
      try {
        expect(git('-C', linked, 'config', 'core.hooksPath')).toBe(mainHooks)
        marker('pre-commit')
        marker('pre-push')
        git('-C', linked, 'add', 'githooks')
        git('-C', linked, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'tree hooks')
        expect(fixture.read('tree-pre-commit').split('\n')[0]).toBe(path.join(fs.realpathSync(linked), 'githooks/pre-commit'))

        const head = git('-C', linked, 'rev-parse', 'HEAD')
        git('-C', linked, 'push', '-q', 'origin', 'HEAD:main')
        const [hook, remoteName, remoteUrl, refs] = fixture.read('tree-pre-push').split('\n')
        expect(hook).toBe(path.join(fs.realpathSync(linked), 'githooks/pre-push'))
        expect([remoteName, remoteUrl]).toEqual(['origin', remote])
        // stdin с пушимыми ref'ами доходит до хука worktree.
        expect(refs.split(' ').slice(1, 3)).toEqual([head, 'refs/heads/main'])
        // Логика хука основного чекаута (preflight через npm) не запускалась.
        expect(fs.existsSync(path.join(scratch, 'observed-args'))).toBe(false)
        expect(git('--git-dir', remote, 'rev-parse', 'main')).toBe(head)

        // Код выхода хука worktree решает исход push.
        marker('pre-push', 3)
        expect(() => git('-C', linked, 'push', '-q', 'origin', 'HEAD:refs/heads/rejected')).toThrow()
        expect(() => git('--git-dir', remote, 'rev-parse', '--verify', '-q', 'rejected')).toThrow()
      } finally {
        removeDir(scratch)
      }
    })

    it('runs its own checks in the checkout that owns core.hooksPath', () => {
      const fixture = setupMainCheckout()
      const { scratch, repo, git } = fixture
      try {
        fixture.commitFile(repo, 'components/Main.tsx')
        git('-C', repo, 'push', '-q', 'origin', 'main')
        expect(fs.existsSync(path.join(scratch, 'tree-pre-push'))).toBe(false)
        expect(fixture.observedArgs().slice(0, 4)).toEqual(['run', 'check:preflight', '--', '--changed-files-file'])
        expect(fixture.observedScope()).toEqual(['components/Main.tsx'])

        // Относительный путь хука (core.hooksPath=githooks) при CDPATH с «.»: cd
        // печатает каталог, но хук всё равно узнаёт себя и не передаёт запуск.
        const manual = runIsolatedCli('sh', ['githooks/pre-push', 'origin', fixture.remote], repo, { ...fixture.fixtureEnv, CDPATH: '.' })
        expect(manual.status).toBe(0)
        expect(manual.stdout).not.toContain('githook(pre-push): running')
      } finally {
        removeDir(scratch)
      }
    })
  })

  it('skips preflight when the push only deletes refs', () => {
    const fixture = setupFixture()
    const { scratch, repo, git } = fixture
    try {
      git('-C', repo, 'push', '-q', 'origin', 'main:refs/heads/stale')
      git('-C', repo, 'config', 'core.hooksPath', HOOKS_DIR)
      git('-C', repo, 'push', '-q', 'origin', '--delete', 'stale')
      expect(fs.existsSync(path.join(scratch, 'observed-args'))).toBe(false)
    } finally {
      removeDir(scratch)
    }
  })

  it('falls back to the upstream diff when Git passes no pushed refs', () => {
    const fixture = setupFixture()
    const { scratch, repo, remote, git } = fixture
    try {
      const result = runIsolatedCli('sh', [path.join(HOOKS_DIR, 'pre-push'), 'origin', remote], repo, fixture.fixtureEnv)
      expect(result.status).toBe(0)
      expect(fixture.observedArgs()).toEqual(['run', 'check:preflight', '--', '--base-ref', 'origin/main'])
      expect(git('-C', repo, 'status', '--porcelain')).toBe('')
    } finally {
      removeDir(scratch)
    }
  })
})
