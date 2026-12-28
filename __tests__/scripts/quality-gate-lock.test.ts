import path from 'node:path'
import { makeTempDir, removeDir, runNodeCli } from './cli-test-utils'

const lockModule = require('@/scripts/quality-gate-lock')

describe('quality-gate-lock', () => {
  const originalOwned = process.env.MT_QUALITY_GATE_LOCK_OWNED
  const originalBusyExit = process.env[lockModule.QUALITY_GATE_BUSY_EXIT_ENV]

  /**
   * Окружение дочернего процесса задаётся явно для обеих переменных гейта (#3837):
   * `runNodeCli` наследует `process.env`, и обязательный шаг с
   * MT_QUALITY_GATE_BUSY_EXIT_CODE=75 иначе превращал нейтральный пропуск в 75.
   * Пустая строка — «не задано»: `resolveQualityGateBusyExitCode('')` даёт 0.
   */
  const gateChildEnv = ({ busyExitCode = '' }: { busyExitCode?: string } = {}) => ({
    MT_QUALITY_GATE_LOCK_OWNED: '',
    [lockModule.QUALITY_GATE_BUSY_EXIT_ENV]: busyExitCode,
  })

  /**
   * Обе проверки «занятого гейта» требуют, чтобы гейт кто-то держал. Раньше это
   * молча обеспечивал внешний прогон jest — и тест падал ровно у того, кто
   * следует правилу проекта «занятый гейт не ждём, гоним с
   * MT_QUALITY_GATE_LOCK_OWNED=1»: такой прогон гейт не берёт, конкурента нет,
   * SKIPPED не наступает. Теперь конкуренцию обеспечивает сам тест: берём
   * гейт, а если он уже занят внешним прогоном — этого и достаточно.
   * `releaseQualityGateLock` в afterEach безопасен: он no-op, когда мы не
   * захватывали, и снимает лок только у своего же pid.
   */
  const ensureGateHeld = () => {
    delete process.env.MT_QUALITY_GATE_LOCK_OWNED
    try {
      lockModule.acquireQualityGateLock({ name: 'owner', detectProcesses: false })
    } catch {
      // гейт уже держит внешний прогон — конкуренция и так есть
    }
  }

  afterEach(() => {
    lockModule.releaseQualityGateLock()
    if (originalOwned === undefined) delete process.env.MT_QUALITY_GATE_LOCK_OWNED
    else process.env.MT_QUALITY_GATE_LOCK_OWNED = originalOwned
    if (originalBusyExit === undefined) delete process.env[lockModule.QUALITY_GATE_BUSY_EXIT_ENV]
    else process.env[lockModule.QUALITY_GATE_BUSY_EXIT_ENV] = originalBusyExit
  })

  it('parses process rows and ignores the current command ancestry', () => {
    const rows = lockModule.parseProcessTable(`
      10 1 npm run test:run
      11 10 node /repo/scripts/run-with-quality-gate-lock.js test:run -- jest
      12 11 /repo/node_modules/.bin/jest --runInBand
      20 1 /repo/node_modules/playwright/cli.js test
    `)

    const conflicts = lockModule.findConflictingQualityProcesses({
      rows,
      root: '/repo',
      currentPid: 11,
      getCwd: () => '/repo',
    })

    expect(conflicts.map((row: { pid: number }) => row.pid)).toEqual([12, 20])
  })

  it('counts only processes of this exact checkout, not prefix siblings or nested worktrees', () => {
    const rows = lockModule.parseProcessTable(`
      30 1 node /w/repo-a/node_modules/.bin/jest --runInBand
      31 1 node /w/repo/.claude/worktrees/x/node_modules/.bin/jest
      32 1 node /w/repo/.codex-temp/deploy/node_modules/.bin/jest
      33 1 node /srv/w/repo/node_modules/.bin/jest
      34 1 node /w/repo/node_modules/.bin/jest --runInBand
      35 1 node /w/repo-a/node_modules/.bin/jest --rootDir=/w/repo
      36 1 npm run test:run
    `)
    const nestedCheckouts = new Set(['/w/repo/.claude/worktrees/x', '/w/repo/.codex-temp/deploy'])
    const cwdByPid: Record<number, string> = { 36: '/w/repo', 30: '/w/repo-a' }

    const conflicts = lockModule.findConflictingQualityProcesses({
      rows,
      root: '/w/repo',
      currentPid: 99,
      getCwd: (pid: number) => cwdByPid[pid] || '',
      isCheckoutDir: (dir: string) => nestedCheckouts.has(dir),
    })

    expect(conflicts.map((row: { pid: number }) => row.pid)).toEqual([34, 35, 36])
  })

  it('blocks a second process and releases the atomic lock for the next run', () => {
    const tempDir = makeTempDir('quality-gate-lock-')
    const lockPath = path.join(tempDir, 'quality-gate.lock')
    const modulePath = require.resolve('@/scripts/quality-gate-lock')
    delete process.env.MT_QUALITY_GATE_LOCK_OWNED

    lockModule.acquireQualityGateLock({ name: 'owner', lockPath, detectProcesses: false })

    const attempt = (name: string) =>
      runNodeCli(
        [
          '-e',
          `const lock=require(${JSON.stringify(modulePath)});` +
            `try{lock.acquireQualityGateLock({name:${JSON.stringify(name)},lockPath:${JSON.stringify(lockPath)},detectProcesses:false});lock.releaseQualityGateLock();}` +
            `catch(error){console.error(error.code+':'+error.message);process.exit(73)}`,
        ],
        gateChildEnv()
      )

    const blocked = attempt('blocked')
    expect(blocked.status).toBe(73)
    expect(blocked.stderr).toContain('QUALITY_GATE_BUSY')
    expect(blocked.stderr).toContain(`pid=${process.pid}`)

    lockModule.releaseQualityGateLock()
    const allowed = attempt('allowed')
    expect(allowed.status).toBe(0)

    removeDir(tempDir)
  })

  it('returns a neutral skipped result instead of waiting or rerunning through the wrapper', () => {
    const wrapperPath = require.resolve('@/scripts/run-with-quality-gate-lock')
    ensureGateHeld()
    const result = runNodeCli(
      [wrapperPath, 'concurrent-test', '--', process.execPath, '-e', 'process.exit(41)'],
      gateChildEnv()
    )

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('quality-gate-lock: SKIPPED')
    expect(result.stdout).toContain('do not wait, poll, or rerun this command')
  })

  it.each([
    ['android:release:check', 'Android'],
    ['ios:release:check', 'iOS'],
    ['release:check', 'Aggregate'],
  ])('fails closed if mandatory %s is skipped by a busy lock', (name, label) => {
    const wrapperPath = require.resolve('@/scripts/run-with-quality-gate-lock')
    ensureGateHeld()
    const result = runNodeCli(
      [wrapperPath, name, '--', process.execPath, '-e', 'console.log("unexpected-child-start");process.exit(41)'],
      gateChildEnv()
    )
    expect(result.status).toBe(73)
    expect(result.stdout).toContain('quality-gate-lock: SKIPPED')
    expect(result.stderr).toContain('quality-gate-lock: BLOCKED')
    expect(result.stderr).toContain(`${label} release check did not run`)
    expect(result.stdout).not.toContain('unexpected-child-start')
    expect(result.stdout).not.toContain('[native-release-check]')
  })

  it('blocks an actual pre-push preflight on contention, without launching the child', () => {
    const wrapperPath = require.resolve('@/scripts/run-with-quality-gate-lock')
    ensureGateHeld()
    const result = runNodeCli(
      [wrapperPath, 'check:preflight', '--', process.execPath, '-e', 'console.log("unexpected-child-start")'],
      { ...gateChildEnv(), MT_PRE_PUSH_REQUIRED: '1' },
    )
    expect(result.status).toBe(73)
    expect(result.stderr).toContain('mandatory pre-push preflight did not run')
    expect(result.stdout).not.toContain('unexpected-child-start')
  })

  // Вызывающий процесс может сам быть обязательным шагом (#3837): нейтральный
  // режим дочернего процесса не зависит от его MT_QUALITY_GATE_BUSY_EXIT_CODE.
  it.each([
    ['without a caller busy code', undefined],
    ['when the caller is a mandatory step with busy code 75', '75'],
  ])('returns the same skipped result for direct Jest setup contention %s', (_label, callerBusyExit) => {
    if (callerBusyExit === undefined) delete process.env[lockModule.QUALITY_GATE_BUSY_EXIT_ENV]
    else process.env[lockModule.QUALITY_GATE_BUSY_EXIT_ENV] = callerBusyExit
    const setupPath = require.resolve('@/scripts/jest-quality-gate-setup')
    ensureGateHeld()
    const result = runNodeCli(
      [
        '-e',
        `Promise.resolve(require(${JSON.stringify(setupPath)})()).then(()=>process.exit(41))`,
      ],
      gateChildEnv()
    )

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('quality-gate-lock: SKIPPED')
    expect(result.stdout).toContain('active gate owner is responsible for failures')
  })

  it('exits with the code a mandatory step asks for instead of a neutral zero (#3371)', () => {
    const setupPath = require.resolve('@/scripts/jest-quality-gate-setup')
    const script = `Promise.resolve(require(${JSON.stringify(setupPath)})()).then(()=>process.exit(41))`
    ensureGateHeld()

    const mandatory = runNodeCli(['-e', script], gateChildEnv({ busyExitCode: '75' }))
    expect(mandatory.status).toBe(75)
    expect(mandatory.stdout).toContain('quality-gate-lock: SKIPPED')

    // Мусор в переменной не превращает пропуск в произвольный код.
    expect(lockModule.resolveQualityGateBusyExitCode({ [lockModule.QUALITY_GATE_BUSY_EXIT_ENV]: 'yes' })).toBe(0)
    expect(lockModule.resolveQualityGateBusyExitCode({ [lockModule.QUALITY_GATE_BUSY_EXIT_ENV]: '300' })).toBe(0)
    expect(lockModule.resolveQualityGateBusyExitCode({})).toBe(0)
  })
})
