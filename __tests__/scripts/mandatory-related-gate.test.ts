import fs from 'node:fs'
import path from 'node:path'
const { makeTempDir, runIsolatedGit, removeDir } = require('./cli-test-utils')
const { exactPushScope, exactIdentity, localeRequiresFull, relatedExclusions, selectRequiredRelated, receipt } = require('@/scripts/lib/mandatoryRelatedGate')
const { completeRelatedReport, relatedReportEvidence, runStrictRelatedPartitions } = require('@/scripts/related-jest-tests')

describe('mandatory full related selection', () => {
  const capped = { full: false, selected: ['fast.test.ts'], notRun: ['outside.test.ts'] }
  const expanded = { full: true, selected: ['fast.test.ts', 'outside.test.ts'], notRun: [] }
  const input = { changedFiles: ['app/index.tsx'], full: false, relatedOnly: false, alreadyRun: ['preflight.test.ts'], localeFull: false }

  it('plans capped then expanded exactly once, never executes the capped subset first', () => {
    const select = jest.fn().mockReturnValueOnce(capped).mockReturnValueOnce(expanded)
    const result = selectRequiredRelated({ ...input, select })
    expect(result.selection).toEqual(expanded)
    expect(result.automatic).toContain('omitted')
    expect(select.mock.calls.map(([args]) => args.full)).toEqual([false, true])
    expect(select.mock.calls.map(([args]) => args.alreadyRun)).toEqual([input.alreadyRun, []])
  })

  it('jumps directly to full for changed existing locale strings, including unknown base', () => {
    const select = jest.fn(() => expanded)
    expect(selectRequiredRelated({ ...input, localeFull: true, select }).selection).toEqual(expanded)
    expect(select.mock.calls).toEqual([[{ changedFiles: input.changedFiles, full: true, alreadyRun: [] }]])
    expect(localeRequiresFull(['i18n/locales/ru/common.ts'])).toBe(true)
    expect(localeRequiresFull(['app/index.tsx'])).toBe(false)
  })

  it('preserves ordinary under-cap and optional diagnostic selection', () => {
    const small = { ...capped, notRun: [] }
    const select = jest.fn(() => small)
    expect(selectRequiredRelated({ ...input, select }).selection).toEqual(small)
    expect(select).toHaveBeenCalledTimes(1)
    const optional = jest.fn(() => capped)
    expect(selectRequiredRelated({ ...input, relatedOnly: true, localeFull: true, select: optional }).selection).toEqual(capped)
    expect(optional).toHaveBeenCalledTimes(1)
  })

  it('measures the real push graph before exclusions: 205 minus predicted 10 cannot suppress mandatory expansion at 200', () => {
    const graph = Array.from({ length: 205 }, (_, i) => `case-${i}.test.ts`)
    const predicted = graph.slice(0, 10)
    const select = jest.fn(({ full, alreadyRun }) => {
      const remaining = graph.filter(name => !alreadyRun.includes(name))
      const over = !full && remaining.length > 200
      return { full, selected: over ? [] : remaining, notRun: over ? remaining : [] }
    })
    const actual = relatedExclusions({ pushRequired: true, predicted })
    expect(actual).toEqual([])
    expect(selectRequiredRelated({ ...input, alreadyRun: actual, select }).selection).toEqual({
      full: true, selected: graph, notRun: [],
    })
    const optional = relatedExclusions({ pushRequired: false, predicted })
    expect(optional).toEqual(predicted)
    expect(selectRequiredRelated({ ...input, relatedOnly: true, alreadyRun: optional, select }).selection).toEqual({
      full: false, selected: graph.slice(10), notRun: [],
    })
  })

  it('fails closed if even full selection still omits tests', () => {
    const select = jest.fn().mockReturnValueOnce(capped).mockReturnValue({ ...expanded, notRun: ['outside.test.ts'] })
    expect(() => selectRequiredRelated({ ...input, select })).toThrow('mandatory selection still contains unexecuted tests')
  })
})

describe('exact pushed scope and locale proof', () => {
  const locale = 'i18n/locales/ru/common.ts'
  function fixture(run: (git: (args: string[]) => string, root: string, base: string) => void) {
    const root = makeTempDir('mandatory-related-')
    const git = (args: string[]) => {
      const result = runIsolatedGit(args, root)
      if (result.status !== 0) throw new Error(result.stderr)
      return result.stdout
    }
    try {
      git(['init', '-q'])
      fs.mkdirSync(path.dirname(path.join(root, locale)), { recursive: true })
      fs.writeFileSync(path.join(root, locale), "export const old = 'same';\n")
      git(['add', '.'])
      git(['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base'])
      run(git, root, git(['rev-parse', 'HEAD']).trim())
    } finally { removeDir(root) }
  }
  function commit(git: (args: string[]) => string) {
    git(['add', '.'])
    git(['-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'change'])
    return git(['rev-parse', 'HEAD']).trim()
  }

  it('binds exact merge-base, HEAD and changed paths; additions-only is not full', () => fixture((git, root, base) => {
    fs.appendFileSync(path.join(root, locale), "export const added = 'new';\n")
    const sha = commit(git)
    const scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(scope).toEqual({ sha, ranges: [[base, base, sha]], files: [locale] })
    expect(localeRequiresFull([locale], { scope, git })).toBe(false)
    const id = exactIdentity(scope, git)
    expect(id).toMatchObject({ sha, bases: [base], tree: expect.stringMatching(/^[0-9a-f]{40}$/), scopeDigest: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(receipt(id, ['a.test.ts'], [], { suites: 1, passed: 1 }, false)).toMatchObject({ sha, mode: 'related', selected: 1, otherStepTests: 0, execution: { suites: 1, passed: 1 } })
    expect(receipt(id, ['a.test.ts'], [], { suites: 1, passed: 1 }, true).mode).toBe('full')
    expect(() => exactPushScope({ changedFiles: [], rangesText: base + ' ' + base + ' ' + sha, git })).toThrow('diff')
    expect(() => exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + base, git })).toThrow('HEAD')
    expect(() => exactPushScope({ changedFiles: [locale], rangesText: '', git })).toThrow('unavailable')
    expect(() => exactPushScope({ changedFiles: [locale], rangesText: 'c'.repeat(40) + ' ' + base + ' ' + sha, git })).toThrow('advertised remote commit differs')
    expect(exactPushScope({ changedFiles: [locale], rangesText: '0'.repeat(40) + ' ' + base + ' ' + sha, git }).sha).toBe(sha)

    fs.writeFileSync(path.join(root, 'untracked.txt'), 'different')
    expect(() => exactIdentity(scope, git)).toThrow('not clean')
  }))

  it('expands any removed/changed existing locale line, including file deletion', () => fixture((git, root, base) => {
    fs.writeFileSync(path.join(root, locale), "export const old = 'changed';\n")
    let sha = commit(git)
    let scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(localeRequiresFull([locale], { scope, git })).toBe(true)
    fs.unlinkSync(path.join(root, locale))
    sha = commit(git)
    scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(localeRequiresFull([locale], { scope, git })).toBe(true)
  }))
  it('forces text diff despite .gitattributes -diff and treats mode-only/nontext changes as full', () => fixture((git, root) => {
    fs.writeFileSync(path.join(root, '.gitattributes'), 'i18n/locales/** -diff\n')
    let base = commit(git)
    fs.writeFileSync(path.join(root, locale), "export const old = 'changed';\n")
    let sha = commit(git)
    expect(git(['diff', '--numstat', base, sha, '--', locale]).startsWith('-\t-\t')).toBe(true)
    let scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(localeRequiresFull([locale], { scope, git })).toBe(true)
    base = sha
    fs.chmodSync(path.join(root, locale), 0o755)
    sha = commit(git)
    scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(localeRequiresFull([locale], { scope, git })).toBe(true)
    base = sha
    fs.appendFileSync(path.join(root, locale), Buffer.from([0, 1]))
    sha = commit(git)
    scope = exactPushScope({ changedFiles: [locale], rangesText: base + ' ' + base + ' ' + sha, git })
    expect(localeRequiresFull([locale], { scope, git })).toBe(true)
  }))
})

describe('complete Jest report evidence', () => {
  const root = '/checkout'
  const selected = ['__tests__/one.test.ts', '__tests__/two.test.ts']
  const result = (name: string) => ({
    name: path.join(root, name),
    status: 'passed',
    assertionResults: [{ fullName: 'actual pass', status: 'passed' }],
  })
  const valid = {
    success: true, wasInterrupted: false,
    numTotalTestSuites: 2, numPassedTestSuites: 2, numFailedTestSuites: 0,
    numPendingTestSuites: 0, numRuntimeErrorTestSuites: 0,
    numTotalTests: 2, numPassedTests: 2, numFailedTests: 0, numPendingTests: 0, numTodoTests: 0,
    testResults: selected.map(result),
  }

  it('requires all exact selected suite paths and actual assertion execution, not a zero exit', () => {
    expect(completeRelatedReport(valid, selected, root)).toBe(true)
    expect(completeRelatedReport(null, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, success: false }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, wasInterrupted: true }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, numPassedTestSuites: 1 }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, numPassedTests: 1 }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, testResults: [result(selected[0])] }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, testResults: [result(selected[0]), result(selected[0])] }, selected, root)).toBe(false)
    expect(completeRelatedReport({ ...valid, testResults: [result(selected[0]), result('other.test.ts')] }, selected, root)).toBe(false)
    for (const status of ['failed', 'skipped', 'pending']) {
      expect(completeRelatedReport({ ...valid, testResults: [result(selected[0]), { ...result(selected[1]), status }] }, selected, root)).toBe(false)
    }
    expect(completeRelatedReport({ ...valid, testResults: [result(selected[0]), { ...result(selected[1]), assertionResults: [] }] }, selected, root)).toBe(false)
  })

  it('rejects focused, pending, disabled and todo assertions with the empty reviewed baseline', () => {
    for (const status of ['pending', 'disabled', 'skipped', 'todo']) {
      const suite = {
        ...result(selected[1]), status: status === 'todo' ? 'passed' : 'focused',
        assertionResults: [...result(selected[1]).assertionResults, { fullName: 'not executed', status }],
      }
      const report = { ...valid, numPendingTests: status === 'todo' ? 0 : 1,
        numTodoTests: status === 'todo' ? 1 : 0, numTotalTests: 3, testResults: [result(selected[0]), suite] }
      expect(relatedReportEvidence(report, selected, root)).toBeNull()
    }
    expect(completeRelatedReport({ ...valid, testResults: [result(selected[0]), { ...result(selected[1]), status: 'focused' }] }, selected, root)).toBe(false)
  })
})

describe('strict related coordinator partitions', () => {
  const { createHash } = require('node:crypto')
  const selected = Array.from({ length: 259 }, (_, i) => `__tests__/${String(i).padStart(3, '0')}.test.ts`)
  const digest = (files: string[]) => createHash('sha256').update([...files].sort().join('\0')).digest('hex')
  const pass = (files: string[]) => ({
    status: 0, failed: [], actualDigest: digest(files), reportDigest: 'a'.repeat(64),
    evidence: { suites: files.length, passed: files.length * 2, pending: 0, todo: 0, nonExecutedAssertions: [] },
  })

  it('executes all exact sorted selections in fresh bounded sequential batches and binds actual union', () => {
    const run = jest.fn(pass)
    const verify = jest.fn()
    const result = runStrictRelatedPartitions([...selected].reverse(), run, verify)
    expect(run.mock.calls.map(([files]) => files)).toEqual([selected.slice(0, 128), selected.slice(128, 256), selected.slice(256)])
    expect(verify).toHaveBeenCalledTimes(4)
    expect(result).toMatchObject({ status: 0, evidence: { suites: 259, passed: 518, actualDigest: digest(selected), partitionSize: 128 } })
    expect(result.evidence.partitions.map((row: { selectedDigest: string; actualDigest: string }) => row.actualDigest === row.selectedDigest)).toEqual([true, true, true])
  })

  it('refuses duplicates before executing and never returns partial evidence on failure or missing actual report', () => {
    const duplicate = jest.fn(pass)
    expect(() => runStrictRelatedPartitions([...selected, selected[0]], duplicate)).toThrow('duplicate selected')
    expect(duplicate).not.toHaveBeenCalled()
    const failed = jest.fn(pass).mockImplementationOnce(pass).mockReturnValueOnce({ ...pass([]), status: 2 })
    expect(runStrictRelatedPartitions(selected, failed)).toEqual({ status: 2, failed: [], evidence: null })
    expect(failed).toHaveBeenCalledTimes(2)
    for (const bad of [{ actualDigest: 'b'.repeat(64) }, { reportDigest: '' }, { evidence: { ...pass(selected.slice(0, 128)).evidence, pending: 1 } }]) {
      const invalid = jest.fn((files: string[]) => ({ ...pass(files), ...bad }))
      expect(runStrictRelatedPartitions(selected, invalid)).toEqual({ status: 1, failed: [], evidence: null })
      expect(invalid).toHaveBeenCalledTimes(1)
    }
  })

  it('checks exact identity between batches and aborts on source drift', () => {
    const run = jest.fn(pass)
    const verify = jest.fn().mockImplementationOnce(() => {}).mockImplementationOnce(() => { throw new Error('source drift') })
    expect(() => runStrictRelatedPartitions(selected, run, verify)).toThrow('source drift')
    expect(run).toHaveBeenCalledTimes(1)
  })
})
