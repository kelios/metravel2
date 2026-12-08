const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const { makeTempDir, runCli } = require('./cli-test-utils')
const {
  parseArgs,
  normalizeChangedFiles,
  ensureShas,
  writeChangedFiles,
} = require('@/scripts/collect-changed-files')

describe('collect-changed-files', () => {
  it('parses args and supports overrides', () => {
    expect(parseArgs([])).toEqual({
      baseSha: '',
      headSha: '',
      outputFile: 'changed_files.txt',
    })

    expect(parseArgs(['--base-sha', 'base123', '--head-sha', 'head456', '--output-file', 'tmp/changed.txt'])).toEqual({
      baseSha: 'base123',
      headSha: 'head456',
      outputFile: 'tmp/changed.txt',
    })
  })

  it('normalizes changed file output', () => {
    expect(normalizeChangedFiles('a\nb\n\n c \n')).toEqual(['a', 'b', 'c'])
  })

  it('requires both SHAs', () => {
    expect(() => ensureShas({ baseSha: '', headSha: 'h' })).toThrow('required')
    expect(() => ensureShas({ baseSha: 'b', headSha: '' })).toThrow('required')
    expect(() => ensureShas({ baseSha: 'b', headSha: 'h' })).not.toThrow()
  })

  it('loads the missing PR head when CI checks out only a synthetic merge commit', () => {
    const dir = makeTempDir('changed-files-shallow-')
    const origin = path.join(dir, 'origin')
    const checkout = path.join(dir, 'runner')
    const output = path.join(dir, 'changed.txt')
    const script = require.resolve('@/scripts/collect-changed-files')
    const git = (cwd: string, ...args: string[]) => {
      const result = runCli('git', args, { cwd, timeoutMs: 5000 })
      if (result.status !== 0) {
        throw new Error(`git ${args.join(' ')} failed (${result.status}): ${result.stderr}`)
      }
      return result.stdout.trim()
    }

    try {
      git(dir, 'init', '-b', 'main', origin)
      git(origin, 'config', 'user.name', 'CI Regression Test')
      git(origin, 'config', 'user.email', 'ci-test@example.invalid')
      git(origin, 'config', 'commit.gpgsign', 'false')
      git(origin, 'commit', '--allow-empty', '-m', 'base')
      const base = git(origin, 'rev-parse', 'HEAD')
      git(origin, 'checkout', '-b', 'pr')
      fs.writeFileSync(path.join(origin, 'quest.txt'), 'quest\n')
      git(origin, 'add', 'quest.txt')
      git(origin, 'commit', '-m', 'head')
      const head = git(origin, 'rev-parse', 'HEAD')
      git(origin, 'checkout', 'main')
      git(origin, 'merge', '--no-ff', '-m', 'synthetic merge', 'pr')
      git(dir, 'clone', '--depth=1', pathToFileURL(origin).href, checkout)

      expect(() => git(checkout, 'cat-file', '-e', `${head}^{commit}`)).toThrow()
      const run = runCli(process.execPath, [script, '--base-sha', base, '--head-sha', head, '--output-file', output], {
        cwd: checkout,
        timeoutMs: 5000,
      })
      expect(run).toEqual(expect.objectContaining({ status: 0 }))
      expect(fs.readFileSync(output, 'utf8')).toBe('quest.txt\n')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('writes changed files to output path', () => {
    const dir = makeTempDir('changed-files-')
    const output = path.join(dir, 'changed.txt')
    const resolved = writeChangedFiles(output, ['a', 'b'])
    expect(resolved).toBe(path.resolve(output))
    expect(fs.readFileSync(output, 'utf8')).toBe('a\nb\n')
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
