'use strict'

/**
 * #5413: `tsc` in a clean checkout does not see `.expo/types/router.d.ts`.
 * Metro writes that file, `typedRoutes` narrows `Href`, and an in-page
 * anchor (`#${string}`) then fails. This check generates the file the same
 * way, typechecks the project with and without it, and requires the old
 * anchor assignment to stay an error.
 */

const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const typesDir = path.join(root, '.expo', 'types')
const routerTypes = path.join(typesDir, 'router.d.ts')
const tscBin = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc')
const fixtureConfig = path.join(root, 'scripts', 'tsconfig.typed-routes-anchor.json')
const fixtureName = 'typed-routes-legacy-anchor-href.ts'

const fail = (message) => {
  process.stderr.write(`typecheck-typed-routes: ${message}\n`)
  process.exit(1)
}

const runTsc = (args) => spawnSync(process.execPath, [tscBin, ...args], {
  cwd: root,
  encoding: 'utf8',
  env: process.env,
})

// The checkout is left as it was found. A leftover declaration goes stale with
// the next new route, and the plain `typecheck` guard then rejects that route.
const originalTypes = fs.existsSync(routerTypes) ? fs.readFileSync(routerTypes) : null
// Ctrl-C reaches `tsc` as well; without a handler Node would exit before restoring.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))
process.on('exit', () => {
  if (originalTypes) fs.writeFileSync(routerTypes, originalTypes)
  else fs.rmSync(routerTypes, { force: true })
})

process.env.EXPO_ROUTER_APP_ROOT = path.join(root, 'app')

fs.rmSync(routerTypes, { force: true })
const withoutTypes = runTsc(['--noEmit', '--pretty', 'false'])
if (withoutTypes.status !== 0) {
  process.stderr.write(withoutTypes.stdout || '')
  process.stderr.write(withoutTypes.stderr || '')
  fail('tsc without generated route types failed')
}

const { requireContext } = require('expo-router/internal/testing')
const { EXPO_ROUTER_CTX_IGNORE } = require('expo-router/_ctx-shared')
const { getTypedRoutesDeclarationFile } = require('@expo/router-server/build/typed-routes/generate')
fs.mkdirSync(typesDir, { recursive: true })
let declaration = ''
try {
  const ctx = requireContext(process.env.EXPO_ROUTER_APP_ROOT, true, EXPO_ROUTER_CTX_IGNORE)
  declaration = getTypedRoutesDeclarationFile(ctx) || ''
} catch (error) {
  fail(`typed route generator threw: ${error && error.stack ? error.stack : error}`)
}
if (!declaration) fail('typed route generator returned an empty declaration')
fs.writeFileSync(routerTypes, declaration)

const withTypes = runTsc(['--noEmit', '--pretty', 'false'])
if (withTypes.status !== 0) {
  process.stderr.write(withTypes.stdout || '')
  process.stderr.write(withTypes.stderr || '')
  fail('tsc with generated route types failed')
}

const rejected = runTsc(['--project', fixtureConfig, '--pretty', 'false', '--noEmit'])
const rejectedOutput = `${rejected.stdout || ''}${rejected.stderr || ''}`
if (rejected.status === 0 || !rejectedOutput.includes('TS2322') || !rejectedOutput.includes(fixtureName)) {
  process.stderr.write(rejectedOutput)
  fail(`the legacy anchor assignment in ${fixtureName} must stay a TS2322`)
}

process.stdout.write('typecheck-typed-routes: clean checkout and generated routes agree; legacy anchor href is rejected\n')
