const fs = require('fs')
const path = require('path')
const { runIsolatedCli, runIsolatedGit, runNodeCli, makeTempDir, writeTextFile, copyScriptWithLocalRequires } = require('./cli-test-utils')
const {
  CHECKS,
  parseArgs,
  buildRunnerArgs,
  buildDownstreamEnv,
  createChangedFilesTempInput,
  removeTempInput,
} = require('@/scripts/run-preflight-checks')

describe('run-preflight-checks', () => {
  it('parses supported args', () => {
    expect(parseArgs([])).toEqual({
      baseRef: '',
      changedFilesFile: '',
      dryRun: false,
      output: 'text',
    })

    expect(parseArgs([
      '--base-ref', 'origin/main',
      '--changed-files-file', 'tmp/changed.txt',
      '--dry-run',
      '--json',
    ])).toEqual({
      baseRef: 'origin/main',
      changedFilesFile: 'tmp/changed.txt',
      dryRun: true,
      output: 'json',
    })
  })

  it('builds downstream runner args with shared changed-files input', () => {
    expect(buildRunnerArgs({
      scriptPath: 'scripts/run-fast-scope-checks.js',
      changedFilesFile: '/tmp/changed.txt',
      dryRun: true,
      output: 'json',
    })).toEqual([
      'scripts/run-fast-scope-checks.js',
      '--changed-files-file',
      '/tmp/changed.txt',
      '--dry-run',
      '--json',
    ])
  })

  it('retains the native coordinator context and scrubs only ordinary child runner controls', () => {
    // Pure dispatch fixture only, not a substitute for the real parent admission.
    const parentEnv = { PATH: '/fixture/git-core:/usr/bin', GIT_EXEC_PATH: '/fixture/git-core', MT_PRE_PUSH_REQUIRED: '1', MT_PRE_PUSH_RANGES: 'actual-parent-range-fixture' }
    const ordinaryEnv = { PATH: '/usr/bin', MT_PRE_PUSH_REQUIRED: '1', MT_PRE_PUSH_RANGES: 'actual-parent-range-fixture' }
    const coordinator = buildDownstreamEnv({ scriptPath: 'scripts/run-pre-push-guards.js', parentEnv, ordinaryEnv, initialIdentity: 'parent-identity', selectiveTestsPassed: true })
    expect(coordinator).toMatchObject(parentEnv)
    expect(coordinator.MT_PRE_PUSH_INITIAL_IDENTITY).toBe('parent-identity')
    for (const scriptPath of ['scripts/run-fast-scope-checks.js', 'scripts/guard-file-complexity-changed.js', 'scripts/run-e2e-changed.js']) {
      const child = buildDownstreamEnv({ scriptPath, parentEnv, ordinaryEnv, initialIdentity: 'parent-identity' })
      expect(child.PATH).toBe('/usr/bin')
      for (const key of ['GIT_EXEC_PATH', 'MT_PRE_PUSH_REQUIRED', 'MT_PRE_PUSH_RANGES', 'MT_PRE_PUSH_INITIAL_IDENTITY']) expect(child).not.toHaveProperty(key)
    }
    expect(parentEnv.GIT_EXEC_PATH).toBe('/fixture/git-core')
    expect(parentEnv.MT_PRE_PUSH_REQUIRED).toBe('1')
    expect(ordinaryEnv.MT_PRE_PUSH_REQUIRED).toBe('1')
  })

  it('retains the exact first OFF-only native range only for the mandatory coordinator', () => {
    const { ANCHOR_SHA }=require('@/scripts/lib/reviewedNumericAcceptedOffAnchor4830')
    const { SCHEMA, selectOffOnlyNativeGuardRoute }=require('@/scripts/lib/reviewedNumericOffOnlyCurrentTransition4830')
    const candidate='a'.repeat(40),ownerRoot='/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
    const GIT_EXEC_PATH='/Applications/Xcode.app/Contents/Developer/usr/libexec/git-core'
    const parentEnv={PATH:GIT_EXEC_PATH+':/usr/bin',GIT_EXEC_PATH,MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:`\n${ANCHOR_SHA} ${ANCHOR_SHA} ${candidate}`}
    expect(selectOffOnlyNativeGuardRoute(parentEnv,ownerRoot,SCHEMA,candidate)).toBe(true)
    const ordinaryEnv={PATH:'/usr/bin',MT_PRE_PUSH_REQUIRED:'1',MT_PRE_PUSH_RANGES:parentEnv.MT_PRE_PUSH_RANGES}
    const coordinator=buildDownstreamEnv({scriptPath:'scripts/run-pre-push-guards.js',parentEnv,ordinaryEnv,initialIdentity:'exact-current-identity'})
    expect(coordinator.GIT_EXEC_PATH).toBe(GIT_EXEC_PATH)
    expect(coordinator.MT_PRE_PUSH_RANGES).toBe(parentEnv.MT_PRE_PUSH_RANGES)
    for(const scriptPath of ['scripts/run-fast-scope-checks.js','scripts/guard-file-complexity-changed.js','scripts/run-e2e-changed.js']){
      const child=buildDownstreamEnv({scriptPath,parentEnv,ordinaryEnv,initialIdentity:'exact-current-identity'})
      expect(child.PATH).toBe('/usr/bin')
      for(const key of ['GIT_EXEC_PATH','MT_PRE_PUSH_REQUIRED','MT_PRE_PUSH_RANGES','MT_PRE_PUSH_INITIAL_IDENTITY'])expect(child).not.toHaveProperty(key)
    }
    expect(parentEnv.MT_PRE_PUSH_RANGES).toBe(`\n${ANCHOR_SHA} ${ANCHOR_SHA} ${candidate}`)
  })

  it('writes and cleans up a temp changed-files file', () => {
    const tempInput = createChangedFilesTempInput(['README.md', 'components/messages/ChatView.tsx'])

    expect(fs.existsSync(tempInput.filePath)).toBe(true)
    expect(fs.readFileSync(tempInput.filePath, 'utf8')).toBe('README.md\ncomponents/messages/ChatView.tsx\n')

    removeTempInput(tempInput)
    expect(fs.existsSync(tempInput.dir)).toBe(false)
  })

  it('emits combined dry-run json payload with shared downstream scope', () => {
    const dir = makeTempDir('preflight-checks-')
    const changedFilesFile = path.join(dir, 'changed.txt')
    writeTextFile(changedFilesFile, 'components/messages/ChatView.tsx\n')

    // Явное значение: тест сам идёт внутри `PREFLIGHT_SKIP_E2E=1 git push` (шаг связанных
    // тестов, #3468) и не должен наследовать пропуск e2e от внешнего прогона.
    const result = runNodeCli([
      'scripts/run-preflight-checks.js',
      '--changed-files-file', changedFilesFile,
      '--dry-run',
      '--json',
    ], { PREFLIGHT_SKIP_E2E: '0' })

    expect(result.status).toBe(0)
    expect(result.stderr).toBe('')

    const payload = JSON.parse(result.stdout)
    expect(payload.contractVersion).toBe(1)
    expect(payload.check).toBe('preflight-checks')
    expect(payload.source).toBe('file')
    expect(payload.changedFiles).toEqual(['components/messages/ChatView.tsx'])
    expect(payload.checks).toHaveLength(CHECKS.length)
    expect(payload.checks.map((item) => item.name)).toEqual([
      'fast-scope-checks',
      'guard-file-complexity-changed',
      'pre-push-guards',
      'e2e-changed',
    ])

    const e2e = payload.checks.find((item) => item.name === 'e2e-changed')
    expect(e2e.payload.check).toBe('e2e-changed')
    expect(e2e.payload.reason).toBe('match')
    expect(e2e.payload.matchedCategories).toEqual(['messages'])
    expect(e2e.payload.specs).toEqual(['e2e/messages.spec.ts'])

    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('names every failed step at the end of a red run', () => {
    // Шаги выполняются все, вывод упавшего уезжает на сотни строк вверх (#3371):
    // без итоговой строки красный прогон читается как зелёный. В пустом каталоге
    // отдельные синтетические шаги возвращают ошибки без обращения к live-репозиторию.
    const dir = makeTempDir('preflight-checks-red-')
    expect(runIsolatedGit(['init', '-q'], dir).status).toBe(0)
    const changedFilesFile = path.join(dir, 'changed.txt')
    writeTextFile(changedFilesFile, 'docs/TESTING.md\n')

    // Copy the real coordinator and its local dependencies into the isolated repository.
    // Its __dirname must not route this red-summary fixture into the live growth
    // reference, current production proof, or archive scan. No growth policy is
    // enrolled in this synthetic repository. Only the child checks are fixtures.
    const runner = 'scripts/run-preflight-checks.js'
    expect(copyScriptWithLocalRequires(dir, runner)).toContain(runner)
    fs.symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'dir')
    fs.mkdirSync(path.join(dir, 'config'), { recursive: true })
    writeTextFile(path.join(dir, 'config/bundle-budget.json'), '{}\n')
    for (const check of CHECKS) {
      writeTextFile(path.join(dir, check.scriptPath), 'process.exitCode = 7\n')
    }
    const result = runIsolatedCli(
      process.execPath,
      [path.join(dir, runner), '--changed-files-file', changedFilesFile],
      dir, { PREFLIGHT_SKIP_E2E: '1' },
    )

    expect(result.status).not.toBe(0)
    for (const name of ['fast-scope-checks', 'guard-file-complexity-changed', 'pre-push-guards']) {
      expect(result.stderr).toContain(`preflight-checks: FAILED ${name} (exit 7)`)
    }
    expect(result.stderr).not.toContain('FAILED e2e-changed')

    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('rejects json output without dry-run', () => {
    const result = runNodeCli([
      'scripts/run-preflight-checks.js',
      '--json',
    ])

    expect(result.status).toBe(2)
    expect(result.stdout).toBe('')
    expect(result.stderr).toContain('--json is supported only with --dry-run')
  })
})

