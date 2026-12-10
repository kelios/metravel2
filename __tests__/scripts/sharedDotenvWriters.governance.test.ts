/**
 * @jest-environment node
 *
 * #3849: общий `.env` в корне чекаута читают все параллельные сессии (Metro,
 * `local:preflight`, `run-backend`). Скрипт, который его переписывает, оставляет
 * чужое значение всем, если не вернёт исходник: так `scripts/e2e-webserver.js`
 * после SIGKILL бросал `EXPO_PUBLIC_API_URL=http://127.0.0.1:<E2E_WEB_PORT>`,
 * а `scripts/build-web-prod.js` навсегда копировал поверх `.env.prod`.
 *
 * Правило: сборочные и e2e-скрипты передают значения через окружение процесса
 * (Expo не перекрывает уже заданный ключ из dotenv, `EXPO_NO_DOTENV=1` отключает
 * файлы целиком) и общий `.env` не пишут. Исключение — только с причиной;
 * исключение, ставшее ненужным, — ошибка.
 */
import fs from 'node:fs'
import path from 'node:path'

import { runIsolatedGit } from './cli-test-utils'

const { findTreeScannerTests } = require('../../scripts/related-jest-tests') as {
  findTreeScannerTests: (changed: string[], scanners?: unknown, testFiles?: string[]) => string[]
}
const THIS_TEST = '__tests__/scripts/sharedDotenvWriters.governance.test.ts'

const ROOT = path.resolve(__dirname, '..', '..')

const EXCEPTIONS: Record<string, string> = {
  'build-prod.sh':
    'снимок .env до `cp .env.$ENV .env` и возврат в trap на EXIT/INT/TERM (restore_env_file); выкат идёт в изолированном worktree',
  'build-dev.sh':
    'находка #3849: `apply_env` копирует .env.dev поверх .env без возврата; перевод на окружение процесса — отдельной карточкой',
}

const JS_WRITE = /\b(?:writeFileSync|copyFileSync|appendFileSync|renameSync|cpSync|createWriteStream|writeFile|copyFile|appendFile|rename|cp)\(([^)]*)\)/g
const ENV_PATH_BINDING = /\b(?:const|let|var)\s+(\w+)\s*=\s*path\.(?:join|resolve)\([^)]*['"`]\.env['"`]\s*\)/g
const SHELL_WRITE = [
  /\b(?:cp|mv|install)\b[^\n#;|&]*\s(?:\.\/)?\.env(?=\s*(?:$|[;&|#\n]))/m,
  /(?:^|[^<])>>?\s*(?:\.\/)?\.env(?=\s*(?:$|[;&|#\n]))/m,
  /\bsed\s+-i\b[^\n]*\s(?:\.\/)?\.env(?=\s*(?:$|[;&|#\n]))/m,
  /\btee\b[^\n|]*\s(?:\.\/)?\.env(?=\s*(?:$|[;&|#\n]))/m,
]

// Путь к общему `.env`, сохранённый в переменную, допустим только как первый
// аргумент чтения. Передача его дальше (`withTemporaryEnvOverrides(envPath, …)`)
// — запись чужими руками: так e2e-webserver патчил `.env` до #3849.
const READ_ONLY_CALL = /\b(?:existsSync|readFileSync|statSync|parseEnvFile|readEnvValue|applyEnvFile)\(\s*$/

function writesSharedDotenv(file: string, source: string): boolean {
  if (file.endsWith('.sh')) return SHELL_WRITE.some((pattern) => pattern.test(source))
  const bindings = [...source.matchAll(ENV_PATH_BINDING)].map((match) => match[1])
  const leaksBinding = bindings.some((name) =>
    [...source.matchAll(new RegExp(`\\b${name}\\b`, 'g'))].some((use) => {
      const before = source.slice(0, use.index)
      if (/\b(?:const|let|var)\s+$/.test(before)) return false
      return !READ_ONLY_CALL.test(before)
    }),
  )
  if (leaksBinding) return true
  return [...source.matchAll(JS_WRITE)].some(([, args]) => {
    // Цель записи — первый аргумент у write/append, второй у copy/rename.
    const [first = '', second = ''] = args.split(',')
    return [first, second].some(
      (arg) => /['"`](?:\.\/)?\.env['"`]/.test(arg) || bindings.some((name) => new RegExp(`^\\s*${name}\\s*$`).test(arg)),
    )
  })
}

// Только файлы под git: локальный `env.sh` (в .gitignore) переключает
// окружение намеренно и в CI его нет. Через `runIsolatedGit` — прямые вызовы
// CLI в тестах запрещены (`cli-runner-policy.test.ts`), а `env -i` отрезает
// GIT_DIR/GIT_INDEX_FILE хука pre-push.
const trackedScripts = (): string[] => {
  const listed = runIsolatedGit(['ls-files', '-z', '--', 'scripts', '*.sh'], ROOT)
  if (listed.status !== 0) throw new Error(`git ls-files failed: ${listed.stderr}`)
  return listed.stdout
    .split('\0')
    .filter((file) => /\.(?:js|cjs|mjs|sh)$/.test(file) && fs.existsSync(path.join(ROOT, file)))
}

describe('shared .env writers (#3849)', () => {
  it('no build or e2e script rewrites the shared .env outside a documented exception', () => {
    const writers = trackedScripts().filter((file) => writesSharedDotenv(file, fs.readFileSync(path.join(ROOT, file), 'utf8')))
    expect(writers.filter((file) => !EXCEPTIONS[file])).toEqual([])
    // Мёртвое исключение — ошибка: скрипт починили, запись в списке больше не нужна.
    expect(Object.keys(EXCEPTIONS).filter((file) => !writers.includes(file))).toEqual([])
  })

  it('pre-push selects this scanner for every file it reads (treeScanners inputs cover the scan)', () => {
    // Правка писателя вне входов шага прошла бы pre-push без этого теста (гейт #3849, P3).
    const uncovered = trackedScripts().filter((file) => !findTreeScannerTests([file], undefined, [THIS_TEST]).includes(THIS_TEST))
    expect(uncovered).toEqual([])
  })

  it('recognises the writer shapes that left .env dirty and ignores other dotenv files', () => {
    const unsafe: Array<[string, string]> = [
      ['scripts/a.js', "const envPath = path.join(rootDir, '.env');\nfs.writeFileSync(envPath, text, 'utf8')"],
      ['scripts/b.js', "const envPath = path.join(repoRoot, '.env')\nfs.copyFileSync(envProdPath, envPath)"],
      ['scripts/c.js', "fs.appendFileSync('.env', 'X=1')"],
      ['scripts/g.js', "const envPath = path.join(rootDir, '.env');\nawait withTemporaryEnvOverrides(envPath, { A: '1' }, run)"],
      ['scripts/d.sh', 'cp ".env.$ENV" .env'],
      ['scripts/e.sh', 'echo X=1 >> .env'],
      ['scripts/f.sh', "sed -i '' 's/a/b/' .env"],
    ]
    const safe: Array<[string, string]> = [
      ['scripts/a.js', "const envPath = path.join(rootDir, '.env');\nif (fs.existsSync(envPath)) parseEnvFile(envPath)"],
      ['scripts/b.js', "fs.copyFileSync('.env.prod', path.join(worktree, '.env.prod'))"],
      ['scripts/c.js', "spawn('node', ['x'], { env: { ...process.env, EXPO_NO_DOTENV: '1' } })"],
      ['scripts/d.sh', 'cp -p .env "$snapshot"'],
      ['scripts/e.sh', 'cp .env.deploy.example .env.deploy'],
      ['scripts/f.sh', 'grep -q KEY .env'],
    ]
    expect(unsafe.filter(([file, code]) => !writesSharedDotenv(file, code))).toEqual([])
    expect(safe.filter(([file, code]) => writesSharedDotenv(file, code))).toEqual([])
  })
})
