'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { crc32 } = require('node:zlib')
const { spawn } = require('node:child_process')
const YAML = require('yaml')
const { DOMParser } = require('@xmldom/xmldom')

const FLOW_ROOT = path.resolve(__dirname, '../e2e/maestro')

function loadManifest(root = FLOW_ROOT) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'suites.json'), 'utf8'))
  if (manifest.schemaVersion !== 1 || manifest.appId !== 'by.metravel.app' || manifest.locale !== 'ru') throw new Error('Invalid native suite manifest')
  for (const key of ['suiteSeconds', 'flowSeconds']) {
    const value = manifest.limits?.[key]
    if (!Number.isInteger(value) || value < 1 || value > 600) throw new Error(`Invalid ${key} budget`)
  }
  if (!manifest.suites || !Object.keys(manifest.suites).length) throw new Error('No native suites')
  const files = new Map()
  const inspectFlow = (file, ancestors = []) => {
    if (!/^[a-z0-9-]+\.yaml$/.test(file)) throw new Error(`Invalid flow filename: ${file}`)
    if (ancestors.includes(file)) throw new Error(`Circular runFlow: ${file}`)
    if (files.has(file)) return
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    const docs = YAML.parseAllDocuments(source)
    if (docs.some((doc) => doc.errors.length) || docs.length !== 2) throw new Error(`Invalid Maestro YAML: ${file}`)
    const [header, commands] = docs.map((doc) => doc.toJSON())
    if (header.appId !== manifest.appId || !Array.isArray(commands) || !commands.length) throw new Error(`Invalid Maestro flow: ${file}`)
    const walk = (value) => {
      if (!value || typeof value !== 'object') return
      if ('retry' in value) throw new Error(`Whole-action retries are forbidden: ${file}`)
      if (value.extendedWaitUntil?.timeout > manifest.limits.flowSeconds * 1000) throw new Error(`Wait exceeds flow budget: ${file}`)
      if (value.runFlow) {
        const dependency = typeof value.runFlow === 'string' ? value.runFlow : value.runFlow.file
        if (dependency) inspectFlow(dependency, [...ancestors, file])
      }
      for (const item of Object.values(value)) walk(item)
    }
    walk(commands)
    files.set(file, source)
  }
  for (const [name, suite] of Object.entries(manifest.suites)) {
    if (!/^[a-z0-9-]+$/.test(name) || !['guest', 'seeded'].includes(suite.account) || !suite.flows?.length) throw new Error(`Invalid suite: ${name}`)
    if (!suite.platforms?.length || suite.platforms.some((platform) => !['android', 'ios-simulator'].includes(platform))) throw new Error(`Unsupported platform: ${name}`)
    if (!Array.isArray(suite.checks) || !suite.checks.length) throw new Error(`Missing explicit checks: ${name}`)
    // These limited flows prove no complete App Review scene. Never inflate it.
    if (!Array.isArray(suite.completeReviewScenes) || suite.completeReviewScenes.length) throw new Error(`Unreviewed App Review coverage claim: ${name}`)
    if (suite.iosDeviceFamily && (!['iPhone', 'iPad'].includes(suite.iosDeviceFamily) || !suite.platforms.includes('ios-simulator'))) throw new Error(`Invalid iOS device family: ${name}`)
    if (suite.runtimeBlockedReason !== undefined && (typeof suite.runtimeBlockedReason !== 'string' || !suite.runtimeBlockedReason.trim())) throw new Error(`Invalid runtime blocker: ${name}`)
    for (const [file, names] of Object.entries(suite.requiredScreenshots || {})) {
      if (!suite.flows.includes(file) || !Array.isArray(names) || !names.length || names.some((shot) => !/^[a-z0-9-]+$/.test(shot))) throw new Error(`Invalid screenshot contract: ${name}`)
    }
    suite.flows.forEach((file) => inspectFlow(file))
  }
  const hash = createHash('sha256').update(JSON.stringify(manifest))
  for (const [file, source] of [...files.entries()].sort()) hash.update(file).update(source)
  for (const file of ['native-e2e.js', 'native-e2e-lib.js', 'native-device-lock.js']) hash.update(fs.readFileSync(path.join(__dirname, file)))
  return { manifest, files: [...files.keys()], definitionSha256: hash.digest('hex') }
}

function assertJunitPass(xml) {
  const errors = []
  const document = new DOMParser({ errorHandler: { warning: (message) => errors.push(message), error: (message) => errors.push(message), fatalError: (message) => errors.push(message) } }).parseFromString(xml, 'application/xml')
  if (errors.length || !['testsuite', 'testsuites'].includes(document.documentElement?.tagName)) throw new Error('Malformed Maestro JUnit report')
  const cases = document.getElementsByTagName('testcase')
  if (!cases.length) throw new Error('Maestro reported no test cases')
  for (const tag of ['failure', 'error', 'skipped']) {
    if (document.getElementsByTagName(tag).length) throw new Error(`Maestro JUnit contains ${tag}`)
  }
  for (const suite of [...Array.from(document.getElementsByTagName('testsuite')), ...Array.from(document.getElementsByTagName('testsuites'))]) {
    for (const attr of ['failures', 'errors', 'skipped']) {
      if (Number(suite.getAttribute(attr) || 0) !== 0) throw new Error(`Maestro JUnit ${attr} is non-zero`)
    }
  }
  return cases.length
}

function runBounded(command, args, { timeoutMs, logPath, env = process.env, signal } = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Positive subprocess timeout required')
  return new Promise((resolve) => {
    const fd = logPath ? fs.openSync(logPath, 'w', 0o600) : null
    let child
    let timer
    let escalation
    let timedOut = false
    let cancelled = false
    let settled = false
    let output = ''
    const stop = () => {
      if (!child?.pid) return
      try { process.kill(-child.pid, 'SIGTERM') } catch { /* Only our process group. */ }
      escalation = setTimeout(() => {
        try { process.kill(-child.pid, 'SIGKILL') } catch { /* It has exited. */ }
      }, 1500)
    }
    const cancel = () => { cancelled = true; stop() }
    const finish = (code, error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      clearTimeout(escalation)
      // The main process may close while a descendant ignores TERM and closes
      // its pipes. Do not leave that descendant controlling the device.
      if (child?.pid) {
        try { process.kill(-child.pid, 'SIGKILL') } catch { /* Our group has exited. */ }
      }
      signal?.removeEventListener('abort', cancel)
      if (fd !== null) fs.closeSync(fd)
      resolve({ code: timedOut ? 124 : cancelled ? 130 : (code ?? 1), timedOut, cancelled, output, error: error?.message })
    }
    if (signal?.aborted) { cancelled = true; finish(130); return }
    try {
      child = spawn(command, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => {
        if (fd !== null) fs.writeSync(fd, chunk)
        if (output.length < 1024 * 1024) output += chunk.toString().slice(0, 1024 * 1024 - output.length)
      })
      child.once('error', (error) => finish(1, error))
      child.once('close', (code) => finish(code))
      signal?.addEventListener('abort', cancel, { once: true })
      timer = setTimeout(() => { timedOut = true; stop() }, timeoutMs)
    } catch (error) { finish(1, error) }
  })
}

function validateSelection(manifest, options) {
  const suite = manifest.suites[options.suite]
  if (!suite || !suite.platforms.includes(options.platform)) throw new Error('Select a known suite and supported platform')
  if (suite.runtimeBlockedReason) throw new Error(suite.runtimeBlockedReason)
  if (suite.releaseOnly && options['dev-client']) throw new Error('Release-only suite cannot run in dev-client mode')
  if (suite.releaseOnly && options.platform === 'ios-simulator') throw new Error('Release-only iOS acceptance requires verified signed device artifact; simulator version metadata is insufficient')
  if (!options.device || !/^[a-zA-Z0-9_.:-]+$/.test(options.device)) throw new Error('An explicit device identifier is required')
  if (options.account !== suite.account) throw new Error(`Suite requires --account ${suite.account}`)
  if (options.locale !== manifest.locale) throw new Error('Current Maestro selectors require --locale ru; other locales are not covered')
  if (!/^\d+$/.test(options.build || '') || !/^\d+(?:\.\d+){0,3}$/.test(options.version || '')) throw new Error('--build and --version must identify the installed candidate')
  const api = new URL(options['api-url'])
  if (!['http:', 'https:'].includes(api.protocol) || api.username || api.password || api.search || api.hash || !['', '/', '/api', '/api/'].includes(api.pathname)) throw new Error('--api-url must be an API origin without credentials')
  return suite
}

function assertSimulatorFamily(device, suite) {
  if (suite.iosDeviceFamily && !device.deviceTypeIdentifier?.startsWith(`com.apple.CoreSimulator.SimDeviceType.${suite.iosDeviceFamily}-`)) {
    throw new Error(`Suite requires an ${suite.iosDeviceFamily} simulator`)
  }
}

function assertNonDebuggableAndroid(info) {
  // Read only flags from dumpsys package for the selected installed package.
  // Some Android versions use pkgFlags, others flags. Missing flags or an
  // explicit debuggable marker in any package flag row is fail-closed.
  const flags = [...info.matchAll(/^\s*(?:pkgFlags|flags)=\[([^\]\r\n]*)\]\s*$/gm)].map((match) => match[1].trim().split(/\s+/))
  if (!flags.length || !flags.some((row) => row.includes('HAS_CODE')) || flags.some((row) => row.includes('DEBUGGABLE'))) {
    throw new Error('Release-only Android smoke requires confirmed non-debuggable installed package flags')
  }
}

function isPngArtifact(png) {
  if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return false
  let offset = 8
  let chunks = 0
  let idatBytes = 0
  let idatClosed = false
  let seenPalette = false
  let colorType
  while (offset + 12 <= png.length && ++chunks <= 10000) {
    const length = png.readUInt32BE(offset)
    const next = offset + length + 12
    if (next > png.length) return false
    const type = png.toString('ascii', offset + 4, offset + 8)
    if (!/^[A-Za-z]{4}$/.test(type) || crc32(png.subarray(offset + 4, next - 4)) !== png.readUInt32BE(next - 4)) return false
    if (chunks === 1) {
      if (type !== 'IHDR' || length !== 13 || !png.readUInt32BE(offset + 8) || !png.readUInt32BE(offset + 12)) return false
      colorType = png[offset + 17]
      const allowedDepths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
      if (!allowedDepths[colorType]?.includes(png[offset + 16]) || png[offset + 18] !== 0 || png[offset + 19] !== 0 || png[offset + 20] > 1) return false
    } else if (type === 'IHDR') return false
    if (type === 'PLTE') {
      if (seenPalette || idatBytes || !length || length > 768 || length % 3 || colorType === 0 || colorType === 4) return false
      seenPalette = true
    } else if (type === 'IDAT') {
      if (idatClosed || (colorType === 3 && !seenPalette)) return false
      idatBytes += length
    } else if (idatBytes) idatClosed = true
    if (type === 'IEND') return length === 0 && idatBytes > 0 && next === png.length
    if (/^[A-Z]/.test(type) && !['IHDR', 'PLTE', 'IDAT'].includes(type)) return false
    offset = next
  }
  return false
}

function optionalLstat(file) {
  try { return fs.lstatSync(file) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

function assertScreenshotArtifacts(root, names = []) {
  if (!names.length) return 0
  // Maestro 2.6.1 places takeScreenshot output under screenshots/ even when
  // --test-output-dir is specified. Older runs put the files directly there.
  const nested = path.join(root, 'screenshots')
  const nestedStat = optionalLstat(nested)
  if (nestedStat && !nestedStat.isDirectory()) throw new Error('Invalid screenshot directory')
  const readScreenshot = (file, name) => {
    const stat = optionalLstat(file)
    if (!stat) return null
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error(`Missing or invalid screenshot: ${name}`)
    const png = fs.readFileSync(file)
    if (!isPngArtifact(png)) throw new Error(`Missing or invalid screenshot: ${name}`)
    return png
  }
  let rootCount = 0
  let nestedCount = 0
  for (const name of names) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`Invalid screenshot name: ${name}`)
    const filename = `${name}.png`
    const direct = readScreenshot(path.join(root, filename), name)
    const inner = nestedStat ? readScreenshot(path.join(nested, filename), name) : null
    if (!direct && !inner) throw new Error(`Missing or invalid screenshot: ${name}`)
    if (direct && inner && !direct.equals(inner)) throw new Error(`Conflicting screenshot: ${name}`)
    if (direct) rootCount++
    if (inner) nestedCount++
  }
  // Don't synthesize a complete set from two individually incomplete layouts.
  if (rootCount !== names.length && nestedCount !== names.length) throw new Error('Incomplete screenshot layout')
  return names.length
}

module.exports = { assertNonDebuggableAndroid, assertSimulatorFamily, assertScreenshotArtifacts, FLOW_ROOT, loadManifest, assertJunitPass, runBounded, validateSelection }
