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
      expect(git('-C', linked, 'rev-parse', '--is-inside-work-tree')).toBe('true')
      expect(git('-C', path.join(scratch, 'test-origin.git'), 'rev-parse', '--is-bare-repository')).toBe('true')
    } finally {
      removeDir(scratch)
    }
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
