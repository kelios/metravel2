import fs from 'node:fs'
import path from 'node:path'
const { makeTempDir, runCli, removeDir } = require('./cli-test-utils')
const { installRelatedFocusGuard } = require('@/scripts/jest-forbid-related-focus')

describe('mandatory-only Jest focus guard', () => {
  it('requires actual installed Circus handler collection and rejects focus events', () => {
    const key = Symbol.for('EVENT_HANDLERS')
    const original = jest.fn()
    const handlers = [original]
    const realm = { Symbol, [key]: handlers }
    const guard = installRelatedFocusGuard({ realm })
    expect(handlers).toEqual([original, guard])
    expect(() => guard({ name: 'add_test', mode: 'only' }, {})).toThrow('focused Jest registration')
    expect(() => guard({ name: 'start_describe_definition', mode: 'only' }, {})).toThrow('focused Jest registration')
    expect(() => guard({ name: 'run_start' }, { hasFocusedTests: true })).toThrow('focused Jest registration')
    expect(() => guard({ name: 'add_test', mode: undefined }, {})).not.toThrow()
    expect(() => guard({ name: 'run_start' }, { hasFocusedTests: false })).not.toThrow()
    expect(() => installRelatedFocusGuard({ realm: { Symbol } })).toThrow('actual Circus event handlers')
  })

  // These are temporary fixture programs, not focused tests in this suite.
  const focusMethod = 'only'
  it.each([
    `test.${focusMethod}('singleton', () => expect(1).toBe(1))`,
    "const {fit}=require('@jest/globals'); fit('singleton', () => expect(1).toBe(1))",
    `const {describe,test}=require('@jest/globals'); describe.${focusMethod}('focused group', () => test('singleton', () => expect(1).toBe(1)))`,
  ])('rejects actual singleton focus under the installed Jest runner: %s', (source) => {
    // On macOS os.tmpdir() may use /var while Jest canonicalizes the root
    // to /private/var; --runTestsByPath must use the same real path.
    const root = fs.realpathSync(makeTempDir('related-focus-fixture-'))
    try {
      const guard = require.resolve('@/scripts/jest-forbid-related-focus')
      const setup = path.join(root, 'setup.js')
      const test = path.join(root, 'singleton.test.js')
      fs.writeFileSync(setup, 'require(' + JSON.stringify(guard) + ').installRelatedFocusGuard()')
      fs.writeFileSync(test, source)
      const config = path.join(root, 'jest.config.js')
      const writeConfig = (guarded: boolean) => fs.writeFileSync(config, 'module.exports=' + JSON.stringify({
        rootDir: root, testEnvironment: require.resolve('jest-environment-node'), transform: {},
        setupFilesAfterEnv: guarded ? [setup] : [],
      }))
      const jestBin = require.resolve('jest/bin/jest')
      writeConfig(true)
      const result = runCli(process.execPath, [jestBin, '--config', config, '--runInBand', '--runTestsByPath', test], { cwd: root })
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('focused Jest registration')
      writeConfig(false)
      const ordinary = runCli(process.execPath, [jestBin, '--config', config, '--runInBand', '--runTestsByPath', test], { cwd: root })
      expect(ordinary.status).toBe(0)
      expect(ordinary.stderr).toMatch(/Tests:\s+1 passed, 1 total/)
    } finally { removeDir(root) }
  })
})
