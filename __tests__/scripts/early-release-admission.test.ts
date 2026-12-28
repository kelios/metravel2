import fs from 'node:fs'
import path from 'node:path'
const { PHASES, phasesFor, inspectAdmissionSource, runEarlyReleaseAdmission } = require('@/scripts/early-release-admission')
const { PRE_PUSH_GUARDS } = require('@/scripts/pre-push-guards')

const sha = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const source = { sha, tree, clean: true }
const guardIds = [...PHASES.source, ...PHASES.dependencies]

describe('early release admission', () => {
  it('uses only named canonical guards, secrets first, without expensive test/build commands', () => {
    expect(PHASES.source[0]).toBe('guard:env-secrets')
    expect(phasesFor('all')).toEqual(guardIds)
    expect(new Set(guardIds).size).toBe(guardIds.length)
    for (const id of guardIds) expect(PRE_PUSH_GUARDS).toContainEqual(expect.objectContaining({ id, script: id }))
    expect(guardIds.some((id: string) => /jest|typecheck|lint|e2e|build|release:check/.test(id))).toBe(false)
    expect(() => phasesFor('unexpected')).toThrow('unknown phase')
  })

  it('runs only the source phase and records exact source before/after without skipping any guard', () => {
    const run = jest.fn(() => ({ status: 0 }))
    const inspect = jest.fn(() => source)
    const log = jest.fn()
    expect(runEarlyReleaseAdmission({ phase: 'source', cwd: '/checkout', requireExact: true, run, inspect, log }))
      .toEqual({ exact: true, phase: 'source', guards: PHASES.source, sha, tree })
    expect(run.mock.calls.map((call: any) => call[1])).toEqual(PHASES.source.map((id: string) => ['run', id]))
    expect(inspect.mock.invocationCallOrder[0]).toBeLessThan(run.mock.invocationCallOrder[0])
    expect(inspect.mock.invocationCallOrder[1]).toBeGreaterThan(run.mock.invocationCallOrder.at(-1))
    expect(log).toHaveBeenCalledWith(expect.stringContaining('exact sha=' + sha + ' tree=' + tree))
  })

  it('fails immediately on the secret guard rather than running later work or emitting a receipt', () => {
    const run = jest.fn(() => ({ status: 1 }))
    const log = jest.fn()
    expect(() => runEarlyReleaseAdmission({ run, inspect: () => source, log })).toThrow('FAILED guard:env-secrets')
    expect(run).toHaveBeenCalledTimes(1)
    expect(log).not.toHaveBeenCalled()
  })

  it('rejects dirty exact source and changed source, while explicitly labeling dirty diagnostics', () => {
    const run = jest.fn(() => ({ status: 0 }))
    const log = jest.fn()
    const dirty = () => ({ ...source, clean: false })
    expect(() => runEarlyReleaseAdmission({ requireExact: true, run, inspect: dirty, log })).toThrow('not clean')
    expect(run).not.toHaveBeenCalled()
    expect(runEarlyReleaseAdmission({ phase: 'dependencies', run, inspect: dirty, log }).exact).toBe(false)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('not exact release receipt'))
    const moving = jest.fn().mockReturnValueOnce(source).mockReturnValue({ ...source, tree: 'c'.repeat(40) })
    log.mockClear()
    expect(() => runEarlyReleaseAdmission({ run, inspect: moving, log })).toThrow('source changed')
    expect(log).not.toHaveBeenCalled()
  })

  it('inspects actual committed tree and dirty tracked/untracked status', () => {
    const run = jest.fn().mockReturnValueOnce({ status: 0, stdout: sha })
      .mockReturnValueOnce({ status: 0, stdout: tree })
      .mockReturnValueOnce({ status: 0, stdout: '?? accidental-file\n' })
    expect(inspectAdmissionSource({ cwd: '/checkout', run })).toEqual({ sha, tree, clean: false })
    expect(run.mock.calls[2][1]).toEqual(['status', '--porcelain=v1', '--untracked-files=all'])
  })

  it('runs both canonical phases before Metro and full-related before selection; leaves final guards', () => {
    const root = path.resolve(__dirname, '../..')
    const build = fs.readFileSync(path.join(root, 'build-prod.sh'), 'utf8')
    const sourceGate = build.indexOf('node scripts/early-release-admission.js --phase source --require-exact')
    const install = build.indexOf('\ninstall_deps\n', sourceGate)
    const parserGate = build.indexOf('node scripts/early-release-admission.js --phase dependencies --require-exact')
    const metro = build.indexOf('stage "экспорт Metro"', parserGate)
    expect(sourceGate).toBeGreaterThan(0)
    expect(install).toBeGreaterThan(sourceGate)
    expect(parserGate).toBeGreaterThan(install)
    expect(metro).toBeGreaterThan(parserGate)
    const runner = fs.readFileSync(path.join(root, 'scripts/run-pre-push-guards.js'), 'utf8')
    const early = runner.indexOf('if (args.relatedOnly && args.full && !args.dryRun) runEarlyReleaseAdmission()')
    expect(early).toBeGreaterThan(0)
    expect(runner.indexOf('const { selection: related, automatic } = selectRequiredRelated', early)).toBeGreaterThan(early)
    expect(runner).toContain('for (const item of guards)')
  })
})
