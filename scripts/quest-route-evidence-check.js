#!/usr/bin/env node
'use strict'

// Synthetic offline fixture diagnostics ONLY. No route authority, source JS,
// provider, catalogue, publication, live ID or production mode in this CLI.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { parseCliArgs, parseCliTokens, UsageError, ExpectedFailureError, runCli } = require('./lib/cli-contract')
const { validateOrderedFootRouteEvidence } = require('./lib/questRouteEvidence')

const USAGE = 'Usage: node scripts/quest-route-evidence-check.js --offline --synthetic-only --root=<absolute-private-canonical-directory> --approval-sha256=<independent-fixture-manifest-sha256>'
const CLI_SPEC = {
  name: 'quest-route-evidence-check', usage: USAGE, selection: 'none',
  flags: { offline: { type: 'boolean', required: true }, 'synthetic-only': { type: 'boolean', required: true },
    root: { type: 'string', required: true }, 'approval-sha256': { type: 'string', required: true } },
}
// Deliberately small fixture-only bounds; NOT actual route policy or a cap lift.
const MANIFEST_BYTES = 8192
const SOURCE_BYTES = 65536
const LIMITS = Object.freeze({ maxReceiptBytes: 524288, maxWaypoints: 32, maxVertices: 4096 })
const NAMES = Object.freeze({ manifest: 'approval.json', source: 'source.json', receipt: 'receipt.json' })
const hex = value => typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const ownShape = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k))
const syntheticId = value => typeof value === 'string' && value.trim() === value && /^synthetic-[a-z0-9-]+$/.test(value) && !value.endsWith('-')
const stamp = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.nlink, stat.size, stat.mtimeMs, stat.ctimeMs]
const sameStamp = (a, b) => stamp(a).every((v, i) => v === stamp(b)[i])
const exactIdentity = stat => Number.isSafeInteger(stat.dev) && Number.isSafeInteger(stat.ino) && stat.ino > 0
class FixtureRefused extends Error {}
function reject(reason) { throw new FixtureRefused(reason) }

function checkRoot(root, prior = null) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || root !== path.normalize(root) || root === path.parse(root).root
    || typeof process.getuid !== 'function' || fs.realpathSync(root) !== root) reject('root-not-canonical-private')
  const stat = fs.lstatSync(root)
  if (!stat.isDirectory() || !exactIdentity(stat) || stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0
    || (prior && !sameStamp(stat, prior))) reject('root-not-canonical-private')
  return stat
}

function checkFile(stat, rootStat, cap) {
  if (!stat.isFile() || !exactIdentity(stat) || stat.uid !== rootStat.uid || stat.dev !== rootStat.dev || stat.nlink !== 1
    || (stat.mode & 0o077) !== 0 || !Number.isSafeInteger(stat.size) || stat.size < 1) reject('file-not-private-regular')
  if (stat.size > cap) reject('file-size-limit')
}

function readFixture(root, rootStat, name, cap) {
  // Only fixed basenames; no manifest-controlled path. No link following and
  // no blocking on a swapped non-regular file while open/fstat catches it.
  checkRoot(root, rootStat)
  if (!Object.values(NAMES).includes(name) || !Number.isInteger(fs.constants.O_NOFOLLOW)
    || fs.constants.O_NOFOLLOW <= 0 || !Number.isInteger(fs.constants.O_NONBLOCK)
    || fs.constants.O_NONBLOCK <= 0) reject('file-open-policy')
  const filename = path.join(root, name)
  const before = fs.lstatSync(filename)
  checkFile(before, rootStat, cap)
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const opened = fs.fstatSync(fd)
    checkFile(opened, rootStat, cap)
    if (!sameStamp(before, opened)) reject('file-identity-changed')
    checkRoot(root, rootStat)
    const bytes = Buffer.alloc(opened.size)
    let read = 0
    while (read < bytes.length) {
      const n = fs.readSync(fd, bytes, read, bytes.length - read, read)
      if (n <= 0) reject('file-identity-changed')
      read += n
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, bytes.length) !== 0) reject('file-identity-changed')
    const after = fs.fstatSync(fd), named = fs.lstatSync(filename)
    if (!sameStamp(opened, after) || !sameStamp(opened, named)) reject('file-identity-changed')
    checkRoot(root, rootStat)
    return { bytes, identity: opened }
  } finally { fs.closeSync(fd) }
}

function canonical(bytes) {
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!Buffer.from(JSON.stringify(data), 'utf8').equals(bytes)) reject('fixture-noncanonical-json')
    return data
  } catch { reject('fixture-noncanonical-json') }
}

function checkSyntheticPacket(args) {
  try {
    if (!args || args.offline !== true || args.syntheticOnly !== true || !hex(args.approvalSha256)) reject('synthetic-mode-required')
    const rootStat = checkRoot(args.root)
    const manifestFile = readFixture(args.root, rootStat, NAMES.manifest, MANIFEST_BYTES), manifestBytes = manifestFile.bytes
    if (hash(manifestBytes) !== args.approvalSha256) reject('approval-digest')
    const manifest = canonical(manifestBytes)
    if (!ownShape(manifest, ['schema', 'scope', 'sourceSha256', 'receiptSha256'])
      || manifest.schema !== 'quest-route-synthetic-approval-v1' || manifest.scope !== 'synthetic-diagnostic-only'
      || !hex(manifest.sourceSha256) || !hex(manifest.receiptSha256)) reject('approval-shape')
    const sourceFile = readFixture(args.root, rootStat, NAMES.source, SOURCE_BYTES), sourceBytes = sourceFile.bytes
    if (hash(sourceBytes) !== manifest.sourceSha256) reject('source-digest')
    const source = canonical(sourceBytes)
    if (!ownShape(source, ['schema', 'questId', 'intro', 'variantId', 'mode', 'loop', 'points'])
      || source.schema !== 'quest-route-synthetic-source-v1' || !syntheticId(source.questId) || !syntheticId(source.variantId)
      || typeof source.intro !== 'string' || !source.intro.trim() || source.mode !== 'foot' || typeof source.loop !== 'boolean'
      || !Array.isArray(source.points) || source.points.length > LIMITS.maxWaypoints
      || !source.points.every(p => ownShape(p, ['id', 'role', 'lat', 'lng']) && syntheticId(p.id))) reject('source-not-synthetic')
    const expected = { questId: source.questId, sourceDigest: hash(sourceBytes), introDigest: hash(Buffer.from(source.intro, 'utf8')),
      variantId: source.variantId, mode: source.mode, loop: source.loop, points: source.points }
    const receiptFile = readFixture(args.root, rootStat, NAMES.receipt, LIMITS.maxReceiptBytes), receiptBytes = receiptFile.bytes
    checkRoot(args.root, rootStat)
    for (const [name, file, cap] of [[NAMES.manifest, manifestFile, MANIFEST_BYTES],
      [NAMES.source, sourceFile, SOURCE_BYTES], [NAMES.receipt, receiptFile, LIMITS.maxReceiptBytes]]) {
      const final = fs.lstatSync(path.join(args.root, name))
      checkFile(final, rootStat, cap)
      if (!sameStamp(file.identity, final)) reject('file-identity-changed')
    }
    checkRoot(args.root, rootStat)
    const result = validateOrderedFootRouteEvidence(expected, receiptBytes, { receiptSha256: manifest.receiptSha256 }, LIMITS)
    // Pin binds selected fixture bytes; caller provenance is NOT proved by it.
    if (result.status !== 'verified-shape') return { status: 'HOLD', reason: result.reason, scope: 'synthetic-shape-only' }
    return { status: 'verified-synthetic-shape', fingerprint: result.fingerprint, distanceM: result.distanceM, scope: 'synthetic-shape-only' }
  } catch (error) {
    // Never echo raw paths, fixture bodies or filesystem exception strings.
    return { status: 'HOLD', reason: error instanceof FixtureRefused ? error.message : 'fixture-unavailable', scope: 'synthetic-shape-only' }
  }
}
const parseArgs = tokens => parseCliTokens(tokens, CLI_SPEC)
function main() {
  let args
  try { args = parseCliArgs(process.argv, CLI_SPEC) } catch (error) {
    if (error instanceof UsageError) throw new UsageError('invalid synthetic-only arguments')
    throw error
  }
  const result = checkSyntheticPacket(args)
  console.log(JSON.stringify(result))
  if (result.status !== 'verified-synthetic-shape') throw new ExpectedFailureError('synthetic shape not verified')
}
module.exports = { CLI_SPEC, parseArgs, checkSyntheticPacket }
if (require.main === module) runCli(main, { name: CLI_SPEC.name, usage: USAGE })
