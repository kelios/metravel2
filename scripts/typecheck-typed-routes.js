'use strict'

/**
 * #5413: a clean checkout does not see `.expo/types/router.d.ts`. Metro
 * writes that file, `typedRoutes` narrows `Href`, and an in-page anchor
 * then fails. Check with and without generated types, then restore the
 * pre-existing file (or remove only our generated file) on all exits.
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

const fail = (message) => { throw new Error(message) }
const existing = (file) => {
  try { return fs.lstatSync(file) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

// Keep the original in a unique sibling directory outside the .expo/types
// glob. Never overwrite an unrelated file if Metro regenerates it concurrently.
function withRouteTypeTransaction(file, run) {
  const dir = path.dirname(file)
  fs.mkdirSync(dir, { recursive: true })
  if (fs.realpathSync(dir) !== path.resolve(dir)) fail('generated route path is not a regular directory')
  const prior = existing(file)
  if (prior && !prior.isFile()) fail('existing router.d.ts is not a regular file')
  const work = fs.mkdtempSync(path.join(path.dirname(dir), '.typed-routes-5413-'))
  const backup = path.join(work, 'router.d.ts.aside')
  const staged = path.join(work, 'router.d.ts.generated')
  let generated = null
  const restore = () => {
    try {
      if (generated) {
        const stat = existing(file)
        if (stat) {
          if (!stat.isFile() || stat.dev !== generated.dev || stat.ino !== generated.ino
              || !fs.readFileSync(file).equals(generated.bytes)) {
            fail(`router.d.ts changed concurrently; kept foreign file${existing(backup) ? ` and original at ${backup}` : ''}`)
          }
          fs.unlinkSync(file)
        }
      }
      if (existing(backup)) {
        // Exclusive restore also refuses any file appearing after our check.
        try { fs.linkSync(backup, file) }
        catch (error) {
          if (error?.code === 'EEXIST') fail(`router.d.ts appeared concurrently; kept foreign file and original at ${backup}`)
          throw error
        }
        fs.unlinkSync(backup)
      }
    } finally {
      if (existing(staged)) fs.unlinkSync(staged)
      // A concurrent replacement keeps the original backup for recovery.
      if (!existing(backup)) fs.rmdirSync(work)
    }
  }
  try {
    if (prior) fs.renameSync(file, backup)
    return run((declaration) => {
      if (generated) fail('duplicate route declaration write')
      const bytes = Buffer.from(declaration)
      fs.writeFileSync(staged, bytes, { flag: 'wx' })
      const stat = fs.lstatSync(staged)
      // Exclusive link is atomic: no partial canonical declaration, and a
      // concurrent Metro write cannot be replaced by our temporary file.
      fs.linkSync(staged, file)
      generated = { dev: stat.dev, ino: stat.ino, bytes }
    })
  } finally {
    restore()
  }
}

const runTsc = (args) => spawnSync(process.execPath, [tscBin, ...args], { cwd: root, encoding: 'utf8' })
const output = (result) => `${result.stdout || ''}${result.stderr || ''}`
const requireGreen = (result, message) => {
  if (result.status !== 0 || result.error) {
    process.stderr.write(output(result))
    fail(message)
  }
}

function main() {
  process.env.EXPO_ROUTER_APP_ROOT = path.join(root, 'app')
  withRouteTypeTransaction(routerTypes, (writeGenerated) => {
    requireGreen(runTsc(['--noEmit', '--pretty', 'false']), 'tsc without generated route types failed')
    const { requireContext } = require('expo-router/internal/testing')
    const { EXPO_ROUTER_CTX_IGNORE } = require('expo-router/_ctx-shared')
    const { getTypedRoutesDeclarationFile } = require('@expo/router-server/build/typed-routes/generate')
    const ctx = requireContext(process.env.EXPO_ROUTER_APP_ROOT, true, EXPO_ROUTER_CTX_IGNORE)
    const declaration = getTypedRoutesDeclarationFile(ctx) || ''
    if (!declaration) fail('typed route generator returned an empty declaration')
    writeGenerated(declaration)
    requireGreen(runTsc(['--noEmit', '--pretty', 'false']), 'tsc with generated route types failed')
    const rejected = runTsc(['--project', fixtureConfig, '--pretty', 'false', '--noEmit'])
    const errors = output(rejected).split(/\r?\n/).filter((line) => /error TS\d+:/.test(line))
    if (rejected.error || !Number.isInteger(rejected.status) || rejected.status === 0 || errors.length !== 1
        || !errors[0].includes(fixtureName) || !errors[0].includes('error TS2322:')) {
      process.stderr.write(output(rejected))
      fail(`the legacy anchor assignment in ${fixtureName} must stay a TS2322`)
    }
  })
  process.stdout.write('typecheck-typed-routes: clean checkout and generated routes agree; legacy anchor href is rejected\n')
}

if (require.main === module) {
  try { main() } catch (error) {
    process.stderr.write(`typecheck-typed-routes: ${error?.message || error}\n`)
    process.exitCode = 1
  }
}
module.exports = { withRouteTypeTransaction }
