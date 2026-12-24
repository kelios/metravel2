import fs from 'node:fs'
import path from 'node:path'

import { makeTempDir, removeDir, runCli, writeTextFile } from './cli-test-utils'

// Проверка гоняет настоящий скрипт на макете чекаута: `tsc` и генератор Expo подменены
// файлами, поэтому тест видит только то, что скрипт оставляет после себя.
const SCRIPT = path.resolve(process.cwd(), 'scripts/typecheck-typed-routes.js')
let root: string

const write = (file: string, content: string) => writeTextFile(path.join(root, file), content)
const routerTypes = () => path.join(root, '.expo/types/router.d.ts')

beforeEach(() => {
  root = makeTempDir('typed-routes-')
  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true })
  fs.copyFileSync(SCRIPT, path.join(root, 'scripts/typecheck-typed-routes.js'))
  write('node_modules/expo-router/internal/testing.js', 'exports.requireContext = () => ({})')
  write('node_modules/expo-router/_ctx-shared.js', 'exports.EXPO_ROUTER_CTX_IGNORE = /x/')
  write('node_modules/@expo/router-server/build/typed-routes/generate.js',
    "exports.getTypedRoutesDeclarationFile = () => 'fresh'")
  write('node_modules/typescript/bin/tsc', `
    const fs = require('fs')
    const types = fs.existsSync('.expo/types/router.d.ts') ? fs.readFileSync('.expo/types/router.d.ts', 'utf8') : ''
    if (process.argv.includes('--project')) {
      console.log('typed-routes-legacy-anchor-href.ts: error TS2322')
      process.exit(1)
    }
    if (types === 'stale' || (types && process.env.FAIL_WITH_TYPES)) process.exit(1)
  `)
})

afterEach(() => removeDir(root))

const run = (env: Record<string, string> = {}) =>
  runCli(process.execPath, [path.join(root, 'scripts/typecheck-typed-routes.js')], { cwd: root, env })

it('leaves no generated declaration in a clean checkout, on success and on failure', () => {
  const passed = run()
  expect(passed.stderr).toBe('')
  expect(passed.status).toBe(0)
  expect(fs.existsSync(routerTypes())).toBe(false)

  expect(run({ FAIL_WITH_TYPES: '1' }).status).toBe(1)
  expect(fs.existsSync(routerTypes())).toBe(false)
})

it('ignores a stale Metro declaration and puts it back', () => {
  write('.expo/types/router.d.ts', 'stale')
  expect(run().status).toBe(0)
  expect(fs.readFileSync(routerTypes(), 'utf8')).toBe('stale')
  expect(fs.readdirSync(path.dirname(routerTypes()))).toEqual(['router.d.ts'])
})
