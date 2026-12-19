/**
 * @jest-environment node
 *
 * #3857: `build-dev.sh` used to `cp .env.dev .env` and never restore it, so a
 * dev build left the shared `.env` of the checkout (read by every parallel
 * session: Metro, `local:preflight`, `run-backend`) on the dev environment.
 * The values now reach the export through the process environment
 * (`scripts/run-with-env-file.js`, `EXPO_NO_DOTENV=1`).
 *
 * The whole script runs here in a scratch copy: `yarn` and `npx` are stubs, so
 * `clean_all` and the export touch only the copy and nothing is deployed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils'

const ROOT = path.resolve(__dirname, '..', '..')
const LAUNCHER = path.join(ROOT, 'scripts/run-with-env-file.js')
const { parseEnvFile, buildChildEnv } = require(LAUNCHER) as {
  parseEnvFile: (file: string) => Record<string, string>
  buildChildEnv: (vars: Record<string, string>, base: Record<string, string>) => Record<string, string>
}

const PROBE_KEYS = ['FROM_FILE', 'SPACED', 'SHARED_KEY', 'SHARED_ONLY', 'EXPO_NO_DOTENV', 'NODE_ENV', 'EXPO_ENV']
const printEnv = `process.stdout.write(JSON.stringify(Object.fromEntries(${JSON.stringify(PROBE_KEYS)}.filter((k) => k in process.env).map((k) => [k, process.env[k]]))))`

function writeExecutable(file: string, body: string) {
  writeTextFile(file, body)
  fs.chmodSync(file, 0o755)
}

describe('run-with-env-file (#3857)', () => {
  let work: string

  beforeEach(() => {
    work = makeTempDir('run-with-env-file-')
    writeTextFile(path.join(work, '.env.dev'), [
      '# comment',
      'FROM_FILE=dev-value',
      'SPACED = "quoted value"',
      'SHARED_KEY=from-file',
      'bad-key=ignored',
      '',
    ].join('\n'))
  })

  afterEach(() => removeDir(work))

  it('passes the file to the command through its environment; explicit variables win', () => {
    const result = runCli(process.execPath, [LAUNCHER, '.env.dev', '--', process.execPath, '-e', printEnv], {
      cwd: work,
      env: { SHARED_KEY: 'from-process' },
    })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      FROM_FILE: 'dev-value',
      SPACED: 'quoted value',
      SHARED_KEY: 'from-process',
      EXPO_NO_DOTENV: '1',
    })
  })

  it('keeps the reading rules build-web-prod.js relies on and drops names env cannot carry', () => {
    const vars = parseEnvFile(path.join(work, '.env.dev'))
    expect(vars).toMatchObject({ FROM_FILE: 'dev-value', SPACED: 'quoted value' })
    expect(buildChildEnv(vars, {})).not.toHaveProperty('bad-key')
  })

  it('returns the command exit code and refuses a missing file or a malformed call', () => {
    expect(runCli(process.execPath, [LAUNCHER, '.env.dev', '--', process.execPath, '-e', 'process.exit(7)'], { cwd: work }).status).toBe(7)
    expect(runCli(process.execPath, [LAUNCHER, '.env.missing', '--', 'true'], { cwd: work }).status).toBe(1)
    expect(runCli(process.execPath, [LAUNCHER, '.env.dev', 'true'], { cwd: work }).status).toBe(2)
  })

  it('forwards SIGTERM to the command, as build-dev.sh stops a hung export by PID', async () => {
    const ready = path.join(work, 'ready')
    const stopped = path.join(work, 'stopped')
    const child = spawn(process.execPath, [
      LAUNCHER, '.env.dev', '--', process.execPath, '-e',
      `const fs = require('fs'); process.on('SIGTERM', () => { fs.writeFileSync(${JSON.stringify(stopped)}, 'SIGTERM'); process.exit(0) });` +
        `fs.writeFileSync(${JSON.stringify(ready)}, '1'); setInterval(() => {}, 1000)`,
    ], { cwd: work, stdio: 'ignore' })
    const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)))
    for (let attempt = 0; attempt < 200 && !fs.existsSync(ready); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    expect(fs.existsSync(ready)).toBe(true)
    child.kill('SIGTERM')
    expect(await exited).toBe(0)
    expect(fs.readFileSync(stopped, 'utf8')).toBe('SIGTERM')
  })
})

describe('build-dev.sh leaves the shared .env untouched (#3857)', () => {
  let work: string

  beforeEach(() => {
    work = makeTempDir('build-dev-env-')
    for (const file of ['build-dev.sh', 'scripts/use-node.sh', 'scripts/lib/mkpath-rsync.sh', 'scripts/ensure-node-version.js', 'scripts/run-with-env-file.js', '.node-version', '.nvmrc', 'package.json']) {
      if (!fs.existsSync(path.join(ROOT, file))) continue
      fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true })
      fs.copyFileSync(path.join(ROOT, file), path.join(work, file))
    }
    writeTextFile(path.join(work, '.env'), 'SHARED_KEY=shared-local\nSHARED_ONLY=only-in-shared\n')
    writeTextFile(path.join(work, '.env.dev'), 'SHARED_KEY=dev-value\nFROM_FILE=dev-only\n')
    writeExecutable(path.join(work, 'bin/yarn'), '#!/bin/sh\nexit 0\n')
    // The export stub records what the bundle would have been built with.
    writeExecutable(path.join(work, 'bin/npx'), `#!/bin/sh
"${process.execPath}" -e '${printEnv.replace(/'/g, "'\\''")}' > export-env.json
mkdir -p dist/dev && echo '<html></html>' > dist/dev/index.html
echo "Exported: dist/dev"
`)
  })

  afterEach(() => removeDir(work))

  it('builds dev from .env.dev without rewriting .env', () => {
    const before = fs.readFileSync(path.join(work, '.env'))
    const mtimeBefore = fs.statSync(path.join(work, '.env')).mtimeMs

    const result = runCli('bash', ['build-dev.sh'], {
      cwd: work,
      env: { PATH: `${path.join(work, 'bin')}${path.delimiter}${process.env.PATH}`, DEPLOY: '0' },
    })
    expect(result.stderr + result.stdout).toContain('Сборка завершена успешно')
    expect(result.status).toBe(0)

    expect(fs.readFileSync(path.join(work, '.env')).equals(before)).toBe(true)
    expect(fs.statSync(path.join(work, '.env')).mtimeMs).toBe(mtimeBefore)
    expect(JSON.parse(fs.readFileSync(path.join(work, 'export-env.json'), 'utf8'))).toEqual({
      FROM_FILE: 'dev-only',
      SHARED_KEY: 'dev-value',
      EXPO_NO_DOTENV: '1',
      NODE_ENV: 'dev',
      EXPO_ENV: 'dev',
    })
  })
})
