#!/usr/bin/env node

/**
 * Stage 7 regression guard: web bundle size budget.
 *
 * Reads the production web build chunks from `dist/prod/_expo/static/js/web`,
 * groups them by logical chunk name (filename without the content hash), and
 * compares raw + gzip + Brotli sizes against the committed budget in
 * `config/bundle-budget.json`. A `<logical>:<owner>` row with a `marker`
 * splits one logical name by owner instead of summing it (#2085).
 *
 * Goal: prevent the travel-route performance refactor (see
 * docs/TRAVEL_PERFORMANCE_REFACTOR.md, этап 7) from silently regressing.
 *
 * Usage:
 *   node scripts/guard-bundle-budget.js            # report only (exit 0)
 *   node scripts/guard-bundle-budget.js --fail     # exit 1 on any breach
 *   node scripts/guard-bundle-budget.js --json      # machine-readable output
 *   node scripts/guard-bundle-budget.js --update    # rewrite budget from current build
 */

const fs = require('fs')
const path = require('path')
const { parseExpression } = require('@babel/parser')
const { createReportContext, roundedByteLimit } = require('./lib/bundleBudgetReport')
const { registryFromSources, stripCompactChunkMetadata } = require('./lib/webChunkMetadataArtifact')
const { compressedSizesSync } = require('./lib/compressedSizes')
const { readRouteVariants, resolveEagerRoutePolicy, variantExtraFiles } = require('./lib/eagerRouteVariants')
const { evaluateCanonicalGrowth, POLICY_PATH, assertPolicyBoundary } = require('./lib/bundleGrowthPolicy')

const repoRoot = path.join(__dirname, '..')
const DEFAULT_TOLERANCE_PCT = 5
const MAX_GLOBAL_REQUEST_SPARE_PCT = 5
// #3662: 32 bytes covers the observed 29-byte spread from Metro module IDs.
const MAX_NAMED_BROTLI_JITTER_BYTES = 32
// Owner-approved allowance above an exact measured pin (06.12.2026). The pin itself
// still equals the canonical measurement; the allowance is a separate reviewed field.
const MAX_EXACT_BROTLI_HEADROOM_BYTES = 1024
const DEFAULT_BUDGET_DESCRIPTION =
  'Web bundle size budget (KB). Regression guard: critical path + eager chunks and total JS. Regenerate with `node scripts/guard-bundle-budget.js --update`, then re-curate key chunks. Runs in release:check after build:web:prod.'

function resolveRepoPath(value, fallback) {
  if (!value) return fallback
  return path.isAbsolute(value) ? value : path.join(repoRoot, value)
}

const jsDir = resolveRepoPath(
  process.env.BUNDLE_BUDGET_JS_DIR,
  path.join(repoRoot, 'dist', 'prod', '_expo', 'static', 'js', 'web'),
)
const htmlDir = resolveRepoPath(
  process.env.BUNDLE_BUDGET_HTML_DIR,
  path.join(repoRoot, 'dist', 'prod'),
)
const budgetPath = resolveRepoPath(
  process.env.BUNDLE_BUDGET_CONFIG,
  path.join(repoRoot, 'config', 'bundle-budget.json'),
)
const contractTestPath = resolveRepoPath(
  process.env.BUNDLE_BUDGET_CONTRACT_TEST,
  path.join(repoRoot, '__tests__', 'scripts', 'bundle-budget-release-contract.test.ts'),
)

const EAGER_REQUEST_PIN_START = '// bundle-budget-sync:eager-requests:start'
const EAGER_REQUEST_PIN_END = '// bundle-budget-sync:eager-requests:end'

const args = process.argv.slice(2)
const FAIL = args.includes('--fail')
const JSON_OUT = args.includes('--json')
const UPDATE = args.includes('--update')
const LOCAL_HARD_CHECK = args.includes('--local-hard-check')
const report = !UPDATE && (FAIL || JSON_OUT || args.includes('--report'))
  ? createReportContext({ root: repoRoot, budgetPath, persist: args.includes('--report') })
  : null

function die(msg) {
  if (report) report.errors.push(msg)
  console.error(msg)
  process.exit(1)
}

// Optional stable numeric production evidence. This does not change any
// measured budget or permit a report without the ordinary hard/growth gates.
let stableNumericPolicy = null
let stableReleaseEvidence = null
if (/^[a-f0-9]{32}$/.test(process.env.BUNDLE_BUDGET_RUN_ID || '')) {
  try {
    stableNumericPolicy = require('./lib/granularNumericReleasePolicy').readStableNumericPolicy(repoRoot)
    if (stableNumericPolicy) {
      if (!FAIL || UPDATE || LOCAL_HARD_CHECK || !args.includes('--report')) throw new Error()
      stableReleaseEvidence = require('./lib/granularNumericReleaseEvidence')
    }
  } catch {
    die('Required stable numeric budget policy unavailable')
  }
}
const stableHtmlRows = stableNumericPolicy ? new Map() : null

function requireEagerRequestBudget(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  if (!Number.isInteger(value.maxRequests) || value.maxRequests <= 0) {
    throw new Error(`${label}.maxRequests must be a positive integer.`)
  }
  if (
    !value.maxRequestsByRoute ||
    typeof value.maxRequestsByRoute !== 'object' ||
    Array.isArray(value.maxRequestsByRoute)
  ) {
    throw new Error(`${label}.maxRequestsByRoute must be an object.`)
  }
  const routeEntries = Object.entries(value.maxRequestsByRoute)
  if (routeEntries.length === 0) {
    throw new Error(`${label}.maxRequestsByRoute must not be empty.`)
  }
  for (const [route, limit] of routeEntries) {
    if (
      !route.endsWith('.html') ||
      route.startsWith('/') ||
      route.includes('\\') ||
      route.split('/').includes('..')
    ) {
      throw new Error(`${label} route must be a normalized relative .html path: ${route}.`)
    }
    if (!Number.isInteger(limit) || limit <= 0 || limit > value.maxRequests) {
      throw new Error(`${label}.maxRequestsByRoute.${route} must be a positive integer at most maxRequests.`)
    }
  }
  const highestRouteLimit = Math.max(...routeEntries.map(([, limit]) => limit))
  const fallbackSparePct = ((value.maxRequests - highestRouteLimit) / highestRouteLimit) * 100
  if (fallbackSparePct > MAX_GLOBAL_REQUEST_SPARE_PCT) {
    throw new Error(
      `${label}.maxRequests fallback spare must stay at or below ${MAX_GLOBAL_REQUEST_SPARE_PCT}%.`,
    )
  }
  return {
    maxRequests: value.maxRequests,
    maxRequestsByRoute: Object.fromEntries(routeEntries),
  }
}

function detectLineEnding(source) {
  const crlfCount = source.split('\r\n').length - 1
  const bareLfCount = source.replace(/\r\n/g, '').split('\n').length - 1
  return crlfCount > bareLfCount ? '\r\n' : '\n'
}

function parseEagerRequestPin(source, label) {
  const lines = source.split(/\r?\n/)
  const startIndexes = lines.flatMap((line, index) => (line === EAGER_REQUEST_PIN_START ? [index] : []))
  const endIndexes = lines.flatMap((line, index) => (line === EAGER_REQUEST_PIN_END ? [index] : []))
  if (startIndexes.length !== 1 || endIndexes.length !== 1 || endIndexes[0] <= startIndexes[0] + 1) {
    throw new Error(`${label} must contain exactly one non-empty ordered eager request pin block.`)
  }

  const payload = lines
    .slice(startIndexes[0] + 1, endIndexes[0])
    .map((line) => {
      if (!line.startsWith('// ')) {
        throw new Error(`${label} eager request pin must contain JSON comment lines.`)
      }
      return line.slice(3)
    })
    .join('\n')
  let parsed
  try {
    parsed = JSON.parse(payload)
  } catch {
    throw new Error(`${label} eager request pin must contain valid JSON.`)
  }
  return {
    lines,
    lineEnding: detectLineEnding(source),
    startIndex: startIndexes[0],
    endIndex: endIndexes[0],
    budget: requireEagerRequestBudget(parsed, `${label} eager request pin`),
  }
}

function formatEagerRequestPin(requestBudget) {
  const payload = JSON.stringify(requestBudget, null, 2)
    .split('\n')
    .map((line) => `// ${line}`)
  return [EAGER_REQUEST_PIN_START, ...payload, EAGER_REQUEST_PIN_END]
}

function updateEagerRequestPin(source, requestBudget, label) {
  const current = parseEagerRequestPin(source, label)
  return [
    ...current.lines.slice(0, current.startIndex),
    ...formatEagerRequestPin(requestBudget),
    ...current.lines.slice(current.endIndex + 1),
  ].join(current.lineEnding)
}

function comparableRequestBudget(value) {
  return JSON.stringify({
    maxRequests: value.maxRequests,
    maxRequestsByRoute: Object.fromEntries(
      Object.entries(value.maxRequestsByRoute).sort(([a], [b]) => a.localeCompare(b)),
    ),
  })
}

function replaceFilesWithRollback(filesToReplace) {
  const targetKeys = filesToReplace.map((file) => {
    const realPath = fs.realpathSync.native(file.path)
    return process.platform === 'win32' ? realPath.toLowerCase() : realPath
  })
  if (new Set(targetKeys).size !== filesToReplace.length) {
    throw new Error('Atomic bundle budget sync targets must be distinct.')
  }
  const nonce = `${process.pid}-${Date.now()}`
  const prepared = []
  try {
    for (const [index, file] of filesToReplace.entries()) {
      const stat = fs.statSync(file.path)
      if (!stat.isFile() || fs.lstatSync(file.path).isSymbolicLink()) {
        throw new Error(`Atomic bundle budget sync target must be a regular file: ${file.path}`)
      }
      const preparedFile = {
        ...file,
        tempPath: `${file.path}.${nonce}-${index}.tmp`,
        backupPath: `${file.path}.${nonce}-${index}.backup`,
        mode: stat.mode & 0o7777,
      }
      if (fs.existsSync(preparedFile.tempPath) || fs.existsSync(preparedFile.backupPath)) {
        throw new Error(`Atomic bundle budget sync staging path already exists for ${file.path}.`)
      }
      prepared.push(preparedFile)
      fs.writeFileSync(preparedFile.tempPath, file.content, {
        encoding: 'utf8',
        flag: 'wx',
        mode: preparedFile.mode,
      })
      fs.chmodSync(preparedFile.tempPath, preparedFile.mode)
      file.validate(fs.readFileSync(preparedFile.tempPath, 'utf8'))
    }
  } catch (error) {
    for (const file of prepared) fs.rmSync(file.tempPath, { force: true })
    throw error
  }

  const backedUp = []
  const installed = []
  try {
    for (const file of prepared) {
      fs.renameSync(file.path, file.backupPath)
      backedUp.push(file)
      fs.renameSync(file.tempPath, file.path)
      installed.push(file)
    }
  } catch (error) {
    const rollbackErrors = []
    for (const file of [...installed].reverse()) {
      try {
        fs.rmSync(file.path, { force: true })
      } catch (rollbackError) {
        rollbackErrors.push(`${file.path}: cannot remove partial replacement (${rollbackError.message})`)
      }
    }
    for (const file of [...backedUp].reverse()) {
      if (!fs.existsSync(file.backupPath)) continue
      if (fs.existsSync(file.path)) {
        rollbackErrors.push(`${file.path}: destination occupied; original preserved at ${file.backupPath}`)
        continue
      }
      try {
        fs.renameSync(file.backupPath, file.path)
      } catch (rollbackError) {
        rollbackErrors.push(
          `${file.path}: cannot restore original (${rollbackError.message}); original preserved at ${file.backupPath}`,
        )
      }
    }
    const rollbackSuffix = rollbackErrors.length ? ` Rollback failed: ${rollbackErrors.join('; ')}` : ''
    throw new Error(`Atomic bundle budget sync failed: ${error.message}.${rollbackSuffix}`)
  } finally {
    for (const file of prepared) fs.rmSync(file.tempPath, { force: true })
  }
  for (const file of prepared) fs.rmSync(file.backupPath, { force: true })
}

if (!fs.existsSync(jsDir)) {
  die(
    `Web build chunks not found at ${path.relative(repoRoot, jsDir)}.\n` +
      `Run "npm run build:web:prod" first.`,
  )
}

// Strip the Metro content hash so chunks are stable across builds.
//   entry-1a2b3c4d5e6f.js        -> entry
//   __common-9f8e7d.js           -> __common
//   TravelDetailsContainer-ab12.js -> TravelDetailsContainer
function logicalName(file) {
  return file.replace(/\.js$/, '').replace(/-[0-9a-f]{6,}$/i, '')
}

// #2654: Metro renumbers `__shared-N` between builds, so a module reachable from
// two async roots (the /quests catalog screen, opened by /quests and by the city
// page) cannot be pinned by name. `__shared:<owner>` rows find their one file by
// marker across every shared chunk; shared chunks nobody claims stay covered by
// the release total and the eager route budgets, as before. #2741: Expo's
// granular chunking names a shared chunk `__shared-<owner hash>`, which changes
// with the owner set just the same.
const SHARED_GROUP = '__shared'
function ownerGroupName(name) {
  return /^__shared-[0-9a-f]+$/.test(name) ? SHARED_GROUP : name
}

const KB = 1024
const toKB = (bytes) => Math.round((bytes / KB) * 10) / 10

function stripLoaderMetadata(source) {
  return stripCompactChunkMetadata(source, metadataRegistry)
}

const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'))
const sources = new Map(files.map((file) => [file, fs.readFileSync(path.join(jsDir, file), 'utf8')]))
let metadataRegistry
try { metadataRegistry = registryFromSources(sources.values()) } catch (error) { die(error.message) }
const sizeLabel = (c) => `${toKB(c.raw)} KB raw / ${toKB(c.gzip)} KB gzip / ${toKB(c.brotli)} KB brotli`

// #2085: Metro names a route chunk after its source file, so every
// `app/**/index.tsx` route and every package whose entry is `index.js` land in
// one `index-<hash>.js` group, and one summed ceiling hid WHICH page grew
// (#2082/#2083: a +19.5 KB /quests catalog burnt the spare of seven other
// chunks). A budget row `<logical>:<owner>` with a `marker` splits that group:
// each hashed file goes to the one owner whose marker string occurs in its
// built JS. The hash and the file order are not owner signals — both change
// between builds — and source maps are off in the prod export. A file with no
// owner or with several, and a marker carried by several files, are breaches:
// summing them back silently is exactly the blind spot being closed.
function readOwnerSplits(config) {
  const rows = config && config.chunks && typeof config.chunks === 'object' ? config.chunks : {}
  const splits = new Map()
  for (const [key, spec] of Object.entries(rows)) {
    const separator = key.indexOf(':')
    if (spec && Object.hasOwn(spec, 'brotliJitterBytes')) {
      if (separator <= 0 || !Number.isFinite(spec.maxBrotliKB) || spec.maxBrotliKB <= 0 || Object.hasOwn(spec, 'maxBrotliBytes')) {
        die(`Invalid bundle budget: chunks.${key}.brotliJitterBytes requires a named owner with maxBrotliKB.`)
      }
      if (!Number.isInteger(spec.brotliJitterBytes) || spec.brotliJitterBytes < 1 || spec.brotliJitterBytes > MAX_NAMED_BROTLI_JITTER_BYTES) {
        die(`Invalid bundle budget: chunks.${key}.brotliJitterBytes must be an integer from 1 to ${MAX_NAMED_BROTLI_JITTER_BYTES}.`)
      }
    }
    if (separator <= 0) continue
    const logical = key.slice(0, separator)
    const marker = spec && spec.marker
    if (typeof marker !== 'string' || !marker.trim()) {
      die(`Invalid bundle budget: chunks.${key} must declare a non-empty "marker" string.`)
    }
    const owners = splits.get(logical) || []
    if (owners.some((owner) => owner.marker === marker)) {
      die(`Invalid bundle budget: chunks.${key} repeats the marker of another ${logical} owner.`)
    }
    owners.push({ key, marker })
    splits.set(logical, owners)
  }
  for (const logical of splits.keys()) {
    if (Object.prototype.hasOwnProperty.call(rows, logical)) {
      die(`Invalid bundle budget: chunks.${logical} cannot coexist with its per-owner rows ${logical}:*.`)
    }
  }
  return splits
}
function readForbiddenPayloads(value) {
  if (value === undefined) return new Map()
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length) die('Invalid bundle budget: forbiddenPayloads must be a non-empty object.')
  return new Map(Object.entries(value).map(([name, spec]) => {
    const markers = spec?.markers
    if (!name.trim() || !spec || typeof spec !== 'object' || Array.isArray(spec)
        || !Array.isArray(markers) || !markers.length
        || markers.some((marker) => typeof marker !== 'string' || !marker.trim())
        || new Set(markers).size !== markers.length) {
      die(`Invalid bundle budget: forbiddenPayloads.${name} must declare non-empty unique string markers.`)
    }
    return [name, markers]
  }))
}

function nativeExpoManifestFields(source) {
  // Expo serializes the config as a JS string inside its manifest getter.
  // Parse just that literal, leaving ordinary owner/version properties alone.
  const getters = /\bget\s+manifest\s*\(\s*\)\s*\{\s*return\s*("(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*')/g
  const fields = new Set()
  for (const [, literal] of source.matchAll(getters)) {
    try {
      const { value } = parseExpression(literal)
      const manifest = JSON.parse(value)
      if (!manifest || typeof manifest !== 'object') continue
      if (Object.hasOwn(manifest, 'version')) fields.add('version')
      if (Object.hasOwn(manifest, 'owner')) fields.add('owner')
      if (manifest.ios && Object.hasOwn(manifest.ios, 'buildNumber')) fields.add('ios.buildNumber')
      if (manifest.android && Object.hasOwn(manifest.android, 'versionCode')) fields.add('android.versionCode')
    } catch {
      // An unrelated getter can return a string that is not JSON.
    }
  }
  return [...fields]
}

function readExactBrotliBudget(config) {
  const requireBytes = (value, label) => {
    if (!Number.isSafeInteger(value) || value < 0) die(`${label} must be a non-negative safe integer.`)
    return value
  }
  const chunks = new Map()
  const headroom = new Map()
  for (const [name, row] of Object.entries(config?.chunks || {})) {
    if (row && Object.prototype.hasOwnProperty.call(row, 'brotliHeadroomBytes')) {
      // A headroom never turns a rounded KiB budget into a byte budget and never
      // replaces the pin: `maxBrotliBytes` stays the measured value, growth past
      // `pin + headroom` still stops the build.
      if (!Object.prototype.hasOwnProperty.call(row, 'maxBrotliBytes')) {
        die(`chunks.${name}.brotliHeadroomBytes requires an exact maxBrotliBytes pin.`)
      }
      if (!Number.isInteger(row.brotliHeadroomBytes) || row.brotliHeadroomBytes < 1 || row.brotliHeadroomBytes > MAX_EXACT_BROTLI_HEADROOM_BYTES) {
        die(`chunks.${name}.brotliHeadroomBytes must be an integer from 1 to ${MAX_EXACT_BROTLI_HEADROOM_BYTES}.`)
      }
      headroom.set(name, row.brotliHeadroomBytes)
    }
    if (row && Object.prototype.hasOwnProperty.call(row, 'maxBrotliBytes')) {
      if (Object.prototype.hasOwnProperty.call(row, 'maxBrotliKB')) {
        die(`chunks.${name} must select only one Brotli mode: maxBrotliBytes or maxBrotliKB.`)
      }
      chunks.set(name, requireBytes(row.maxBrotliBytes, `chunks.${name}.maxBrotliBytes`))
    }
  }
  const routes = new Map()
  if (config?.eager && Object.prototype.hasOwnProperty.call(config.eager, 'maxBrotliBytesByRoute')) {
    const rows = config.eager.maxBrotliBytesByRoute
    if (!rows || typeof rows !== 'object' || Array.isArray(rows)) die('eager.maxBrotliBytesByRoute must be an object.')
    if (config.eager.htmlRoutes !== true) die('eager.maxBrotliBytesByRoute requires htmlRoutes=true.')
    for (const [route, value] of Object.entries(rows)) {
      if (!route.endsWith('.html') || route.startsWith('/') || route.includes('\\') || route.split('/').some((part) => !part || part === '..' || part === '.')) {
        die(`eager.maxBrotliBytesByRoute must use a normalized relative .html path: ${route}`)
      }
      const limit = requireBytes(value, `eager.maxBrotliBytesByRoute.${route}`)
      const key = toRouteKey(route)
      routes.set(key, Math.min(limit, routes.get(key) ?? Infinity))
    }
  }
  return { chunks, headroom, routes }
}
let attributionBudget
try { attributionBudget = JSON.parse(fs.readFileSync(budgetPath, 'utf8')) } catch {
  // Preserve the existing update/check diagnostics for missing or invalid config.
}
const ownerSplits = readOwnerSplits(attributionBudget)
const forbiddenPayloads = readForbiddenPayloads(attributionBudget?.forbiddenPayloads)
const exactBrotliBudget = readExactBrotliBudget(attributionBudget)
if (attributionBudget && Object.prototype.hasOwnProperty.call(attributionBudget, 'measurementReference')) {
  try { require('./lib/productionBundleEvidence').validateCalibrationReference(attributionBudget.measurementReference, attributionBudget) }
  catch (error) { die(error.message) }
}
const ownerCandidates = []

// Aggregate per logical chunk (a logical name can map to >1 hashed file
// across incremental builds; sum them so the budget stays meaningful) or, for
// a split logical name, per owner.
const chunks = new Map()
const fileSizes = new Map()
const namedFiles = new Map()
let allRaw = 0
let allGzip = 0
let allBrotli = 0
// Generated loader metadata is measured by the HTML eager and release-total
// budgets; named budgets pin feature code. Before #2741 that was our chunk
// manifest prefix; Expo's granular chunking instead writes each import()'s
// file array into `paths` and appends a completion marker to async chunks
// (~0.3 KB, more than some route-stub ceilings).
const measured = files.map((file) => {
  const buf = fs.readFileSync(path.join(jsDir, file))
  const source = sources.get(file)
  if (stableNumericPolicy) {
    try { stableReleaseEvidence.assertMeasuredSourceBytes(source, buf) } catch {
      die('Stable numeric measured source changed during budget check')
    }
  }
  let budgetSource
  try { budgetSource = stripLoaderMetadata(source) } catch (error) { die(`${file}: ${error.message}`) }
  const budgetBuf = budgetSource.length === source.length ? buf : Buffer.from(budgetSource)
  return { file, buf, budgetSource, budgetBuf }
})
// #2980: one parallel pass instead of ~40 s of sequential Brotli q11.
let compressed
try {
  compressed = compressedSizesSync(measured.flatMap(({ buf, budgetBuf }) => (budgetBuf === buf ? [buf] : [buf, budgetBuf])))
} catch (error) {
  die(error.message)
}
let compressedIndex = 0
for (const { file, buf, budgetSource, budgetBuf } of measured) {
  const raw = buf.length
  const { gzip, brotli } = compressed[compressedIndex++]
  allRaw += raw
  allGzip += gzip
  allBrotli += brotli
  fileSizes.set(file, { raw, gzip, brotli })
  const name = logicalName(file)
  const budgetRaw = budgetBuf.length
  const { gzip: budgetGzip, brotli: budgetBrotli } = budgetBuf === buf ? { gzip, brotli } : compressed[compressedIndex++]
  let budgetKey = name
  const group = ownerGroupName(name)
  const owners = ownerSplits.get(group)
  if (owners) {
    // `paths` lists other chunks' file names, so the marker is looked up in
    // the chunk's own code only.
    const matched = owners.filter((owner) => budgetSource.includes(owner.marker)).map((owner) => owner.key)
    if (group !== SHARED_GROUP || matched.length > 0) {
      ownerCandidates.push({ file, logical: group, owners: matched, raw: budgetRaw, gzip: budgetGzip, brotli: budgetBrotli })
    }
    if (matched.length === 1) budgetKey = matched[0]
  }
  const prev = chunks.get(budgetKey) || { raw: 0, gzip: 0, brotli: 0, files: 0 }
  const named = namedFiles.get(budgetKey) || {}
  named[file] = { raw: budgetRaw, gzip: budgetGzip, brotli: budgetBrotli }
  namedFiles.set(budgetKey, named)
  chunks.set(budgetKey, {
    raw: prev.raw + budgetRaw,
    gzip: prev.gzip + budgetGzip,
    brotli: prev.brotli + budgetBrotli,
    files: prev.files + 1,
  })
}

const ownerErrors = []
for (const candidate of ownerCandidates) {
  if (candidate.owners.length === 0) {
    ownerErrors.push(`Unattributed ${candidate.logical} chunk: ${candidate.file} (${sizeLabel(candidate)})`)
  } else if (candidate.owners.length > 1) {
    ownerErrors.push(
      `Ambiguous ${candidate.logical} chunk: ${candidate.file} matches ${candidate.owners.join(', ')} ` +
        `(${sizeLabel(candidate)})`,
    )
  }
}
const ownerFiles = new Map()
for (const [logical, owners] of ownerSplits) {
  for (const owner of owners) {
    const carriers = ownerCandidates.filter((c) => c.owners.includes(owner.key)).map((c) => c.file)
    ownerFiles.set(owner.key, { marker: owner.marker, files: carriers })
    if (carriers.length > 1) {
      ownerErrors.push(`Owner marker matches ${carriers.length} ${logical} chunks: ${owner.key} in ${carriers.join(', ')}`)
    }
  }
}

if (UPDATE) {
  for (const name of exactBrotliBudget.chunks.keys()) {
    if (!chunks.has(name)) die(`Cannot update bundle budget: exact byte chunk missing from build: ${name}`)
  }
  if (!fs.existsSync(budgetPath)) {
    die(`Cannot update bundle budget: config not found at ${path.relative(repoRoot, budgetPath)}.`)
  }
  if (!fs.existsSync(contractTestPath)) {
    die(`Cannot update bundle budget: contract test not found at ${path.relative(repoRoot, contractTestPath)}.`)
  }

  let existingBudget
  let existingBudgetSource
  try {
    existingBudgetSource = fs.readFileSync(budgetPath, 'utf-8')
    existingBudget = JSON.parse(existingBudgetSource)
  } catch (error) {
    die(`Cannot update bundle budget: invalid config JSON (${error.message}).`)
  }
  if (existingBudget.growthPolicy) die('Cannot update reviewed bundle growth policy or hard pins automatically; review explicit evidence instead.')
  for (const [name, row] of Object.entries(existingBudget.chunks || {})) {
    if (row?.brotliJitterBytes && !chunks.has(name)) {
      die(`Cannot update bundle budget: named Brotli budget missing from build: ${name}`)
    }
  }
  let requestBudget
  let existingContractSource
  try {
    requestBudget = requireEagerRequestBudget(existingBudget.eager, 'bundle budget.eager')
    existingContractSource = fs.readFileSync(contractTestPath, 'utf8')
    parseEagerRequestPin(existingContractSource, 'bundle budget contract test')
  } catch (error) {
    die(`Cannot update bundle budget: ${error.message}`)
  }
  // An owner row absent from the build is dropped like any other absent chunk,
  // but a file that cannot be attributed has no row to be written into.
  if (ownerErrors.length) {
    die(`Cannot update bundle budget: ${ownerErrors.join('; ')}`)
  }

  const deferredChunks = existingBudget.deferredChunks || []
  const deferredSet = new Set(deferredChunks)
  const deferredRaw = [...chunks.entries()].reduce(
    (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.raw : 0),
    0,
  )
  const deferredGzip = [...chunks.entries()].reduce(
    (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.gzip : 0),
    0,
  )
  const deferredBrotli = [...chunks.entries()].reduce(
    (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.brotli : 0),
    0,
  )
  const budget = {
    description: existingBudget.description || DEFAULT_BUDGET_DESCRIPTION,
    ...(existingBudget.measurementReference ? { measurementReference: existingBudget.measurementReference } : {}),
    tolerancePct: DEFAULT_TOLERANCE_PCT,
    deferredChunks,
    ...(Array.isArray(existingBudget.forbiddenChunks)
      ? { forbiddenChunks: existingBudget.forbiddenChunks }
      : {}),
    ...(existingBudget.forbiddenPayloads ? { forbiddenPayloads: existingBudget.forbiddenPayloads } : {}),
    ...(existingBudget.eager ? { eager: existingBudget.eager } : {}),
    total: {
      maxRawKB: toKB(allRaw - deferredRaw),
      maxGzipKB: toKB(allGzip - deferredGzip),
      maxBrotliKB: toKB(allBrotli - deferredBrotli),
    },
    all: {
      maxRawKB: toKB(allRaw),
      maxFiles: files.length,
    },
    chunks: {},
  }
  for (const [name, c] of [...chunks.entries()].sort((a, b) => b[1].raw - a[1].raw)) {
    const previous = existingBudget.chunks?.[name]
    budget.chunks[name] = {
      ...(ownerFiles.has(name) ? { marker: ownerFiles.get(name).marker } : {}),
      ...(exactBrotliBudget.chunks.has(name)
        ? {
            maxBrotliBytes: exactBrotliBudget.chunks.get(name),
            ...(exactBrotliBudget.headroom.has(name) ? { brotliHeadroomBytes: exactBrotliBudget.headroom.get(name) } : {}),
          }
        : { maxBrotliKB: previous?.brotliJitterBytes ? previous.maxBrotliKB : toKB(c.brotli) }),
      ...(previous?.brotliJitterBytes ? { brotliJitterBytes: previous.brotliJitterBytes } : {}),
      maxRawKB: toKB(c.raw),
      maxGzipKB: toKB(c.gzip),
    }
  }
  const budgetLineEnding = detectLineEnding(existingBudgetSource)
  const budgetContent = JSON.stringify(budget, null, 2).replace(/\n/g, budgetLineEnding) + budgetLineEnding
  const contractContent = updateEagerRequestPin(
    existingContractSource,
    requestBudget,
    'bundle budget contract test',
  )
  try {
    replaceFilesWithRollback([
      {
        path: contractTestPath,
        content: contractContent,
        validate: (content) => {
          const writtenPin = parseEagerRequestPin(content, 'updated bundle budget contract test').budget
          if (comparableRequestBudget(writtenPin) !== comparableRequestBudget(requestBudget)) {
            throw new Error('updated bundle budget contract test pin does not match budget.eager.')
          }
        },
      },
      {
        path: budgetPath,
        content: budgetContent,
        validate: (content) => {
          const writtenBudget = JSON.parse(content)
          const writtenRequests = requireEagerRequestBudget(
            writtenBudget.eager,
            'updated bundle budget.eager',
          )
          if (comparableRequestBudget(writtenRequests) !== comparableRequestBudget(requestBudget)) {
            throw new Error('updated bundle budget config lost its eager request limits.')
          }
        },
      },
    ])
  } catch (error) {
    die(`Cannot update bundle budget: ${error.message}`)
  }
  console.log(
    `Wrote budget for ${chunks.size} chunks to ${path.relative(repoRoot, budgetPath)} and synced ` +
      `${path.relative(repoRoot, contractTestPath)}`,
  )
  process.exit(0)
}

if (!fs.existsSync(budgetPath)) {
  die(
    `Budget file not found at ${path.relative(repoRoot, budgetPath)}.\n` +
      `Generate it with "node scripts/guard-bundle-budget.js --update".`,
  )
}

// Keep the declared policy intact for provenance. Variant resolution below
// selects effective eager rows for enforcement; those are not a config edit.
const declaredBudget = JSON.parse(fs.readFileSync(budgetPath, 'utf-8'))
const budget = { ...declaredBudget }
try {
  const standardPath = path.join(repoRoot, 'config/bundle-budget.json')
  const canonicalRoot = require('./build-lock').resolveLockRoot(repoRoot)
  const expectedRoot = path.join(path.dirname(canonicalRoot),'worktrees','deploy-prod')
  assertPolicyBoundary({ budget, standardPath, budgetPath, runId: process.env.BUNDLE_BUDGET_RUN_ID,
    canonicalLayout: fs.realpathSync(repoRoot) === expectedRoot,
    contextPresent: fs.existsSync(path.join(repoRoot, require('./lib/productionBundleEvidence').CONTEXT_FILE)),
    policyPresent: fs.existsSync(path.join(repoRoot,POLICY_PATH)), localHardCheck: LOCAL_HARD_CHECK })
} catch (error) { die(error.message) }

// #3370: a route that delivers a lazy screen is held by the rows of the build it is in. The chunk
// planner makes the same choice from its plan (scripts/lib/eagerRouteVariants.js); here the fact is
// the chunk Expo names after the screen's source file, and the screen in the route's HTML: a chunk next
// to the not-found route (broken compile gate, #2738) keeps the rows of the build without the screen.
let activeRouteVariants = []
// #3479: every declared variant with the ceiling this build is held by. The deploy log has to say which of
// the two rows of a route was chosen - "with the screen" or "without it" - not only when the variant is on.
let routeVariantChoices = []
const variantDelivery = new Map()
const shippedWithoutScreen = []
const routeHtmlHas = (route, marker) =>
  [route, toRouteKey(route)].some((relative) => {
    const file = path.join(htmlDir, relative)
    return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(marker)
  })
if (budget.eager) {
  try {
    const variants = readRouteVariants(budget.eager)
    for (const variant of variants) {
      variantDelivery.set(toRouteKey(variant.route), {
        chunk: variant.chunk,
        marker: variant.whenHtml,
        emitted: files.some((file) => logicalName(file) === variant.chunk),
        documents: [],
      })
    }
    const resolved = resolveEagerRoutePolicy(budget.eager, (variant) => {
      if (!variantDelivery.get(toRouteKey(variant.route)).emitted) return false
      if (routeHtmlHas(variant.route, variant.whenHtml)) return true
      shippedWithoutScreen.push(variant)
      return false
    })
    routeVariantChoices = variants.map((variant) => {
      const withScreen = resolved.active.some((active) => active.route === variant.route)
      return {
        route: toRouteKey(variant.route),
        chunk: variant.chunk,
        choice: withScreen ? 'with-screen' : 'without-screen',
        reason: withScreen
          ? 'chunk in the build and screen in the route HTML'
          : shippedWithoutScreen.some((shipped) => shipped.route === variant.route)
            ? 'chunk in the build, screen not in the route HTML'
            : 'no chunk in the build',
        maxRequests: resolved.policy.maxRequestsByRoute[variant.route],
        maxBrotliKB: resolved.policy.maxBrotliKBByRoute[variant.route],
        maxExtraFiles: withScreen ? variant.maxExtraFiles : 0,
      }
    })
    budget.eager = resolved.policy
    activeRouteVariants = resolved.active
  } catch (error) {
    die(error.message)
  }
}
for (const variant of shippedWithoutScreen) {
  console.warn(
    `⚠️  ${variant.chunk} chunk is in the build, but ${variant.route} does not render the screen ` +
      `(no ${JSON.stringify(variant.whenHtml)} in its HTML): the route keeps the rows of the build without it.`,
  )
}
const tol = 1 + (Number(budget.tolerancePct) || 0) / 100
const forbiddenChunkNames = Array.isArray(budget.forbiddenChunks) ? budget.forbiddenChunks : []
const deferredSet = new Set(Array.isArray(budget.deferredChunks) ? budget.deferredChunks : [])
const deferredRaw = [...chunks.entries()].reduce(
  (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.raw : 0),
  0,
)
const deferredGzip = [...chunks.entries()].reduce(
  (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.gzip : 0),
  0,
)
const deferredBrotli = [...chunks.entries()].reduce(
  (total, [name, chunk]) => total + (deferredSet.has(name) ? chunk.brotli : 0),
  0,
)
const totalRaw = allRaw - deferredRaw
const totalGzip = allGzip - deferredGzip
const totalBrotli = allBrotli - deferredBrotli

const breaches = []
const exactBreaches = new Map()
const forbiddenPayloadFiles = new Map()
for (const file of files) {
  const fields = nativeExpoManifestFields(sources.get(file))
  if (!fields.length) continue
  const label = `Native Expo manifest fields in ${file}: ${fields.join(', ')}`
  breaches.push({ label, forbidden: true })
  exactBreaches.set(label, { label, actual: fields.length, limit: 0, unit: 'count', policy: 'all_emitted_web_js' })
}
for (const [name, markers] of forbiddenPayloads) {
  const carriers = files.filter((file) => markers.some((marker) => sources.get(file).includes(marker)))
  forbiddenPayloadFiles.set(name, carriers)
  if (!carriers.length) continue
  const label = `Forbidden payload present: ${name} in ${carriers.join(', ')}`
  breaches.push({ label, forbidden: true })
  exactBreaches.set(label, { label, actual: carriers.length, limit: 0, unit: 'count', policy: 'all_emitted_web_js' })
}
for (const name of forbiddenChunkNames) {
  if (chunks.has(name)) {
    breaches.push({ label: `Forbidden chunk present: ${name}`, forbidden: true })
  }
}
for (const label of ownerErrors) breaches.push({ label, attribution: true })
for (const [key, { marker, files: carriers }] of ownerFiles) {
  // Same fail-closed rule as the payload markers below: a vanished marker
  // leaves its row guarding nothing.
  if (!carriers.length) breaches.push({ label: `Owner marker not found in build: ${key} ("${marker}")`, missing: true })
}
function roundedKiBLimit(maxKB, tolerance) {
  return Math.round(maxKB * tolerance * 10) / 10
}
// #4309: строка бюджета, которой до порога осталось меньше шума перенумерации
// модулей Metro, краснеет от чужого коммита: новый модуль в графе сдвигает ID
// во всех чанках после себя, и тот же код сжимается на несколько байт иначе
// (TravelDetailsSidebarSection: 4141 → 4148 Б gzip при пороге 4147, #4307).
// Порог тот же, что у наибольшего `brotliJitterBytes`. Это предупреждение, а не
// нарушение: чинится сокращением чанка, пока выкат ещё зелёный.
const NEAR_LIMIT_BYTES = 32
const nearLimits = []
function check(label, actualKB, maxKB, tolerance = tol, actualBytes) {
  if (maxKB == null) return
  const limit = roundedKiBLimit(maxKB, tolerance)
  const bytesLeft = roundedByteLimit(limit) - actualBytes
  if (actualKB <= limit && bytesLeft < NEAR_LIMIT_BYTES) nearLimits.push({ label, bytesLeft })
  if (actualKB > limit) {
    breaches.push({ label, actualKB, maxKB, limitKB: limit })
    exactBreaches.set(label, {
      label, actual: actualBytes, limit: roundedByteLimit(limit), unit: 'bytes',
      policy: 'rounded_kib_0.1', configured_limit_kib: maxKB, checked_limit_kib: limit,
      ...(label.startsWith('EAGER ') ? { basis: budget?.eager?.htmlRoutes === true ? 'html_scripts_with_loader_metadata' : 'configured_chunks_without_loader_metadata' } : {}),
    })
  }
}
function checkBytes(label, actual, limit, basis) {
  if (actual > limit) {
    breaches.push({ label, actual, max: limit })
    exactBreaches.set(label, { label, actual, limit, unit: 'bytes', policy: 'exact_bytes', basis })
  }
}

// #1372: счётчик, а не байты. После сплита #1286 маршрут стал тянуть десятки
// отдельных JS-файлов, и на мобильной задержке 150 мс round-trip'ы доминируют
// над весом — байтовый бюджет этот класс регрессии не видит. Допуска нет:
// счётчик целый и растёт только осознанной правкой разбиения.
//
// Область охвата: считаются ТОЛЬКО eager-запросы, объявленные тегами <script>
// в статическом HTML. Динамические import()-чанки маршрута сюда не попадают:
// прод-замер #1372 дал 62 сетевых JS-запроса до `app-hydrated` при 32 тегах в
// `/search`, то есть примерно половина графа приходит рантаймом и этим гейтом
// не покрыта. Ловить её нужно сетевым прогоном, а не разбором HTML.
function checkCount(label, actual, max) {
  if (max == null) return
  if (actual > max) {
    breaches.push({ label, actual, max })
    exactBreaches.set(label, { label, actual, limit: max, unit: 'count' })
  }
}

// `search/index.html` и `search.html` — одна и та же страница; ключ маршрута
// должен быть один, иначе бюджет пришлось бы дублировать.
function toRouteKey(relativePath) {
  // Static Expo exports also wrote route-group aliases; server output keeps
  // only the public path. A pin for either spelling still guards that path.
  return relativePath.split('/').filter((part) => !/^\([^/]+\)$/.test(part)).join('/').replace(/\/index\.html$/, '.html')
}
const eagerRequestLimits = new Map()
for (const [route, limit] of Object.entries(budget?.eager?.maxRequestsByRoute || {})) {
  const key = toRouteKey(route)
  eagerRequestLimits.set(key, Math.min(limit, eagerRequestLimits.get(key) ?? Infinity))
}
// #3316: `eager.maxBrotliKB` holds only the heaviest HTML route, so a lighter
// route could take back all the foreign code a chunk plan had removed from it
// and stay green: the home page is ~210 KB below the worst route. Routes named
// here get their own Brotli ceiling over the same <script> set.
const eagerBrotliLimits = new Map()
for (const [route, limit] of Object.entries(budget?.eager?.maxBrotliKBByRoute || {})) {
  const key = toRouteKey(route)
  eagerBrotliLimits.set(key, Math.min(limit, eagerBrotliLimits.get(key) ?? Infinity))
}

const exactChunkBrotli = new Map()
for (const [name, b] of Object.entries(budget.chunks || {})) {
  const c = chunks.get(name)
  if (exactBrotliBudget.chunks.has(name)) {
    if (!c) breaches.push({ label: `Exact byte chunk missing from build: ${name}`, missing: true })
    else {
      const delivered = Object.keys(namedFiles.get(name)).reduce((sum, file) => sum + fileSizes.get(file).brotli, 0)
      exactChunkBrotli.set(name, delivered)
      const limit = exactBrotliBudget.chunks.get(name) + (exactBrotliBudget.headroom.get(name) ?? 0)
      checkBytes(`${name} (brotli bytes)`, delivered, limit, 'full_chunk_with_loader_metadata')
    }
  }
  if (!c) continue // chunk dropped/renamed — not a size regression
  check(`${name} (raw)`, toKB(c.raw), b.maxRawKB, tol, c.raw)
  check(`${name} (gzip)`, toKB(c.gzip), b.maxGzipKB, tol, c.gzip)
  if (b.brotliJitterBytes) {
    const limit = roundedByteLimit(roundedKiBLimit(b.maxBrotliKB, tol)) + b.brotliJitterBytes
    checkBytes(`${name} (brotli)`, c.brotli, limit, 'configured_chunks_without_loader_metadata')
  } else if (!exactBrotliBudget.chunks.has(name)) {
    check(`${name} (brotli)`, toKB(c.brotli), b.maxBrotliKB, tol, c.brotli)
  }
}
if (budget.total) {
  if (!budget.growthPolicy) {
    check('TOTAL (raw)', toKB(totalRaw), budget.total.maxRawKB, tol, totalRaw)
    check('TOTAL (gzip)', toKB(totalGzip), budget.total.maxGzipKB, tol, totalGzip)
  }
  check('TOTAL (brotli)', toKB(totalBrotli), budget.total.maxBrotliKB, tol, totalBrotli)
}
// #2857: the whole export directory — every file, deferred chunks included.
// TOTAL excludes deferred chunks and the named rows pin feature code, so the
// bytes and the file count one release puts on the prod disk had no ceiling:
// a release of 15 MB passed while the sealed release on prod held 538 MB. The
// prod side is measured after the stage by scripts/web-ssr-release-audit.sh;
// this row keeps the export itself from growing unnoticed.
if (budget.all && !budget.growthPolicy) {
  check('ALL (raw)', toKB(allRaw), budget.all.maxRawKB, tol, allRaw)
  // #3680: `all.maxFiles` holds the build without a variant's screen. The build that renders it
  // emits the screen's entry points and the shared files its code is planned into: that many files
  // more, and only when the variant is active by the same rule as its eager rows.
  if (budget.all.maxFiles != null) {
    checkCount('ALL (files)', files.length, budget.all.maxFiles + variantExtraFiles(activeRouteVariants))
  }
}

const eagerChunkNames = Array.isArray(budget?.eager?.chunks) ? budget.eager.chunks : []
const missingEagerChunks = eagerChunkNames.filter((name) => !chunks.has(name))
const configuredEager = eagerChunkNames.reduce(
  (result, name) => {
    const chunk = chunks.get(name)
    if (!chunk) return result
    result.raw += chunk.raw
    result.gzip += chunk.gzip
    result.brotli += chunk.brotli
    return result
  },
  { raw: 0, gzip: 0, brotli: 0 },
)
let eager = configuredEager
let eagerPage = null
let eagerRequests = 0
let eagerRequestsPage = null
const eagerRequestBreaches = new Map()
const eagerRequestRoutes = new Set()
const allRouteRequests = new Map()
const routeDelivery = new Map()
const eagerRouteBrotli = new Map()
const payloadRouteCounts = new Map()
if (budget?.eager?.htmlRoutes === true) {
  if (!fs.existsSync(htmlDir)) {
    breaches.push({ label: `EAGER HTML directory missing: ${path.relative(repoRoot, htmlDir)}`, missing: true })
  } else {
    const htmlFiles = []
    const collectHtmlFiles = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) collectHtmlFiles(fullPath)
        else if (entry.isFile() && entry.name.endsWith('.html')) htmlFiles.push(fullPath)
      }
    }
    collectHtmlFiles(htmlDir)
    const candidates = []
    for (const htmlFile of htmlFiles) {
      const htmlBytes = stableHtmlRows ? fs.readFileSync(htmlFile) : null
      const html = htmlBytes ? htmlBytes.toString('utf8') : fs.readFileSync(htmlFile, 'utf8')
      if (stableHtmlRows) {
        const name = path.relative(htmlDir, htmlFile).split(path.sep).join('/')
        stableHtmlRows.set(name, stableReleaseEvidence.meta(htmlBytes))
      }
      const scriptFiles = new Set(
        [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js(?:\?[^"']*)?)["']/gi)]
          .map((match) => {
            try {
              return path.basename(new URL(match[1], 'https://metravel.invalid').pathname)
            } catch {
              return null
            }
          })
          .filter(Boolean),
      )
      const variant = variantDelivery.get(toRouteKey(path.relative(htmlDir, htmlFile).split(path.sep).join('/')))
      if (variant) variant.documents.push({
        rendered: html.includes(variant.marker),
        initial_script: [...scriptFiles].some((file) => logicalName(file) === variant.chunk),
      })
      if (!scriptFiles.size) continue
      const result = {
        raw: 0,
        gzip: 0,
        brotli: 0,
        requests: scriptFiles.size,
        scripts: scriptFiles,
        missing: [],
        file: htmlFile,
      }
      for (const scriptFile of scriptFiles) {
        const sizes = fileSizes.get(scriptFile)
        if (!sizes) {
          result.missing.push(scriptFile)
          continue
        }
        result.raw += sizes.raw
        result.gzip += sizes.gzip
        result.brotli += sizes.brotli
      }
      candidates.push(result)
      const document = path.relative(htmlDir, htmlFile).split(path.sep).join('/')
      routeDelivery.set(document, { raw: result.raw, gzip: result.gzip, brotli: result.brotli, requests: result.requests, missing_files: result.missing })
    }
    if (!candidates.length) {
      breaches.push({ label: 'EAGER HTML route scripts missing', missing: true })
    } else {
      // Самая тяжёлая и самая «многозапросная» страница — не обязательно одна и
      // та же, поэтому счётчик берём отдельным максимумом.
      const heaviestByRequests = candidates.reduce((a, b) => (b.requests > a.requests ? b : a))
      eagerRequests = heaviestByRequests.requests
      eagerRequestsPage = toRouteKey(
        path.relative(htmlDir, heaviestByRequests.file) || path.basename(heaviestByRequests.file),
      )
      // Потолок нужен ПОМАРШРУТНЫЙ: глобальный максимум держит только самый
      // многозапросный маршрут, а регрессия на `/search` (32 → 55) прошла бы
      // под ним незамеченной.
      for (const candidate of candidates) {
        const routeKey = toRouteKey(
          path.relative(htmlDir, candidate.file) || path.basename(candidate.file),
        )
        if (eagerBrotliLimits.has(routeKey) || exactBrotliBudget.routes.has(routeKey)) {
          eagerRouteBrotli.set(routeKey, Math.max(candidate.brotli, eagerRouteBrotli.get(routeKey) ?? 0))
        }
        const routeMax = eagerRequestLimits.get(routeKey)
        const previous = allRouteRequests.get(routeKey)
        allRouteRequests.set(routeKey, {
          requests: Math.max(candidate.requests, previous?.requests ?? 0),
          limit: routeMax ?? budget?.eager?.maxRequests ?? null,
          missing_files: [...new Set([...(previous?.missing_files || []), ...candidate.missing])],
        })
        if (routeMax == null) continue
        eagerRequestRoutes.add(routeKey)
        if (candidate.requests > routeMax) {
          eagerRequestBreaches.set(routeKey, { actual: candidate.requests, max: routeMax })
        }
      }
      // #1393: атрибуция «тяжёлый payload → маршруты, которые его тянут».
      // Ни байтовый, ни счётчиковый бюджет не видят, ЧТО именно приехало на
      // маршрут: #1286 меряет сумму по худшей странице, #1372 — число тегов.
      // Модуль, достижимый из двух и более async-корней, поднимается Metro в
      // shared-чанк без проверки, кому этот чанк нужен, и оба гейта остаются
      // зелёными. Здесь payload опознаётся по маркеру в собранном JS, а не по
      // имени чанка: имена вида `__shared-5` перенумеровываются от сборки к
      // сборке (в #1393 один и тот же payload успел побывать `__shared-5`,
      // `__shared-14` и `__shared-59`), и пин по имени не пережил бы и одной
      // пересборки.
      for (const [payloadName, spec] of Object.entries(budget?.eager?.payloadRoutes || {})) {
        const marker = spec?.marker
        if (!marker) continue
        const carriers = files.filter((file) =>
          fs.readFileSync(path.join(jsDir, file), 'utf8').includes(marker),
        )
        if (!carriers.length) {
          // Маркер пропал — payload переехал, переименовался или вырезан.
          // Молча пропускать нельзя: гейт перестал бы что-либо охранять.
          breaches.push({
            label: `EAGER payload marker not found in build: ${payloadName}`,
            missing: true,
          })
          continue
        }
        const carrierSet = new Set(carriers)
        // Ключи маршрутов, а не файлы: `search/index.html` и `search.html` — одна
        // страница, и без схлопывания она давала бы двойной вклад и в числитель,
        // и в знаменатель.
        const routes = new Set(
          candidates
            .filter((candidate) => [...candidate.scripts].some((script) => carrierSet.has(script)))
            .map((candidate) =>
              toRouteKey(path.relative(htmlDir, candidate.file) || path.basename(candidate.file)),
            ),
        )
        const totalRoutes = new Set(
          candidates.map((candidate) =>
            toRouteKey(path.relative(htmlDir, candidate.file) || path.basename(candidate.file)),
          ),
        )
        payloadRouteCounts.set(payloadName, { routes: routes.size, total: totalRoutes.size })
        checkCount(`EAGER payload routes (${payloadName})`, routes.size, spec.maxRoutes)
        // Односторонний рэтчет `maxRoutes` не защищает конкретный маршрут:
        // освободить главную и одновременно нагрузить карту он разрешает.
        // `mustNotLoad` закрепляет уже освобождённые маршруты поимённо.
        const forbidden = new Set((Array.isArray(spec.mustNotLoad) ? spec.mustNotLoad : []).map(toRouteKey))
        for (const routeKey of forbidden) {
          if (!totalRoutes.has(routeKey)) {
            // Переименованная или исчезнувшая страница молча снимала бы пин —
            // ровно так гейт и перестаёт охранять то, ради чего заведён.
            breaches.push({
              label: `EAGER payload pinned route missing from build: ${payloadName} on ${routeKey}`,
              missing: true,
            })
            continue
          }
          if (routes.has(routeKey)) {
            breaches.push({
              label: `EAGER payload on forbidden route: ${payloadName} on ${routeKey}`,
              forbidden: true,
            })
          }
        }
      }

      const worst = candidates.sort((a, b) => b.brotli - a.brotli)[0]
      eager = { raw: worst.raw, gzip: worst.gzip, brotli: worst.brotli }
      eagerPage = path.relative(htmlDir, worst.file) || path.basename(worst.file)
      for (const candidate of candidates) {
        for (const missing of candidate.missing) {
          const page = path.relative(htmlDir, candidate.file) || path.basename(candidate.file)
          breaches.push({ label: `EAGER HTML asset missing: ${missing} (${page})`, missing: true })
        }
      }
    }
  }
}
if (budget.eager) {
  for (const name of missingEagerChunks) {
    breaches.push({ label: `EAGER chunk missing: ${name}`, missing: true })
  }
  const eagerTol = 1 + (Number(budget.eager.tolerancePct) || 0) / 100
  check('EAGER (raw)', toKB(eager.raw), budget.eager.maxRawKB, eagerTol, eager.raw)
  check('EAGER (gzip)', toKB(eager.gzip), budget.eager.maxGzipKB, eagerTol, eager.gzip)
  check('EAGER (brotli)', toKB(eager.brotli), budget.eager.maxBrotliKB, eagerTol, eager.brotli)
  for (const [routeKey, limit] of eagerBrotliLimits) {
    const bytes = eagerRouteBrotli.get(routeKey)
    if (bytes != null) {
      check(`EAGER (brotli, ${routeKey})`, toKB(bytes), limit, eagerTol, bytes)
    } else if (!eagerRequestLimits.has(routeKey)) {
      // A request-pinned route reports its absence below; do not say it twice.
      breaches.push({ label: `EAGER budgeted route missing from build: ${routeKey}`, missing: true })
    }
  }
  for (const [routeKey, limit] of exactBrotliBudget.routes) {
    const bytes = eagerRouteBrotli.get(routeKey)
    if (bytes == null) breaches.push({ label: `Exact byte route missing from build: ${routeKey}`, missing: true })
    else checkBytes(`EAGER (brotli bytes, ${routeKey})`, bytes, limit, 'html_scripts_with_loader_metadata')
  }
  const wantsRequestBudget =
    budget.eager.maxRequests != null || budget.eager.maxRequestsByRoute != null
  if (wantsRequestBudget && !eagerRequests) {
    breaches.push({ label: 'EAGER HTML request count unavailable (htmlRoutes disabled?)', missing: true })
  }
  for (const [routeKey, { actual, max }] of eagerRequestBreaches) {
    checkCount(`EAGER (requests, ${routeKey})`, actual, max)
  }
  // Общий потолок ловит маршруты без собственной строки бюджета — в том числе
  // только что появившиеся.
  checkCount(
    `EAGER (requests${eagerRequestsPage ? `, worst HTML ${eagerRequestsPage}` : ''})`,
    eagerRequests,
    budget.eager.maxRequests,
  )
  for (const routeKey of eagerRequestLimits.keys()) {
    if (!eagerRequestRoutes.has(routeKey)) {
      breaches.push({ label: `EAGER budgeted route missing from build: ${routeKey}`, missing: true })
    }
  }
  // Тот же fail-closed принцип, что и у счётчика запросов: настроенная
  // атрибуция payload'ов без разбора HTML-маршрутов молчала бы вместо проверки.
  for (const payloadName of Object.keys(budget.eager.payloadRoutes || {})) {
    if (!payloadRouteCounts.has(payloadName)) {
      breaches.push({
        label: `EAGER payload attribution unavailable: ${payloadName} (htmlRoutes disabled?)`,
        missing: true,
      })
    }
  }
}

let growth = null
if (budget.growthPolicy) {
  const localDiagnostic = LOCAL_HARD_CHECK && !process.env.BUNDLE_BUDGET_RUN_ID
  if (localDiagnostic) {
    // The local static release-check image is not the canonical SSR reference.
    // Its hard row checks still run; the following canonical off/on builds are mandatory.
    growth = { schema_version: 1, status: 'local-hard-check' }
  } else {
    try {
      if (LOCAL_HARD_CHECK) throw new Error('Production growth checks cannot use local diagnostics')
      if (!report) throw new Error('Canonical report identity unavailable; run the production wrapper')
      if (breaches.some(item => item.missing || item.attribution)) throw new Error('Incomplete hard measurement')
      const assistant = variantDelivery.get('assistant.html')
      if (assistant?.chunk !== 'AssistantScreen' || !assistant.documents.length ||
          !assistant.documents.every(document => document.rendered === assistant.emitted && document.initial_script === assistant.emitted)) {
        throw new Error('Unverified assistant variant')
      }
      growth = evaluateCanonicalGrowth({ root: repoRoot, budget: declaredBudget, budgetPath, htmlDir, report,
        variant: assistant.emitted ? 'assistant-on' : 'assistant-off',
        current: { 'total.raw': totalRaw, 'total.gzip': totalGzip, 'all.raw': allRaw, 'all.gzip': allGzip, 'all.files': files.length } })
      for (const [metric, row] of Object.entries(growth.metrics)) {
        if (metric === 'all.files') checkCount(`GROWTH ${metric}`, row.actual, row.limit)
        else checkBytes(`GROWTH ${metric}`, row.actual, row.limit)
      }
    } catch (error) {
      // The persisted report is portable/public-safe, unlike raw local
      // exception text (missing files may include absolute paths).
      const reason = error.message.startsWith('Bundle growth policy:') ? error.message : 'missing or invalid canonical growth evidence'
      growth = { schema_version: 1, status: 'unavailable', reason }
      breaches.push({ label: `GROWTH reference unavailable: ${reason}`, missing: true })
    }
  }
}

if (report) {
  const incomplete = breaches.some((breach) => breach.missing || breach.attribution)
  const eagerConfigured = budget?.eager?.htmlRoutes === true || eagerChunkNames.length > 0
  const eagerAvailable = eagerConfigured && (budget?.eager?.htmlRoutes === true
    ? eagerPage !== null && ![...allRouteRequests.values()].some((route) => route.missing_files.length)
    : missingEagerChunks.length === 0)
  const diagnosticEager = !eagerAvailable ? null : budget?.eager?.htmlRoutes === true ? eager
    : [...new Set(eagerChunkNames.flatMap((name) => Object.keys(namedFiles.get(name) || {})))].reduce(
      (sum, file) => {
        const sizes = fileSizes.get(file)
        return { raw: sum.raw + sizes.raw, gzip: sum.gzip + sizes.gzip, brotli: sum.brotli + sizes.brotli }
      },
      { raw: 0, gzip: 0, brotli: 0 },
    )
  report.measurement_status = incomplete ? 'incomplete' : 'complete'
  report.measurements = {
    named: Object.fromEntries([...chunks].map(([name, sizes]) => [name, { raw: sizes.raw, gzip: sizes.gzip, brotli: sizes.brotli, files: namedFiles.get(name) }])),
    files: Object.fromEntries(fileSizes),
    total: { raw: totalRaw, gzip: totalGzip, brotli: totalBrotli },
    all: { raw: allRaw, gzip: allGzip, brotli: allBrotli, files: files.length },
    deferred: { raw: deferredRaw, gzip: deferredGzip, brotli: deferredBrotli },
    eager: {
      status: !eagerConfigured ? 'not_configured' : eagerAvailable ? 'complete' : 'incomplete',
      source: !eagerConfigured ? 'not_configured' : budget?.eager?.htmlRoutes === true ? 'html_routes' : 'configured_chunks',
      raw: diagnosticEager?.raw ?? null, gzip: diagnosticEager?.gzip ?? null, brotli: diagnosticEager?.brotli ?? null,
      route: eagerPage,
      requests: eagerRequestsPage === null ? null : eagerRequests,
      requests_route: eagerRequestsPage,
      requests_by_route: Object.fromEntries(allRouteRequests),
      bytes_by_document: Object.fromEntries(routeDelivery),
      route_variants: Object.fromEntries(variantDelivery),
      payload_routes: Object.fromEntries(Object.keys(budget?.eager?.payloadRoutes || {}).map((name) => [name, payloadRouteCounts.get(name) || { routes: null, total: null }])),
    },
  }
  report.breaches = breaches.map((breach) => exactBreaches.get(breach.label) || {
    label: breach.label,
    actual: breach.forbidden ? 1 : null,
    limit: breach.forbidden ? 0 : null,
    unit: breach.forbidden ? 'count' : 'unavailable',
  })
  if (growth) report.growth = growth
  report.verdict = report.errors.length || growth?.status === 'local-hard-check' ? 'error' : breaches.length ? 'fail' : 'pass'
  if (stableNumericPolicy && report.verdict === 'pass') {
    try {
      stableReleaseEvidence.captureMeasuredBudget(repoRoot, stableNumericPolicy, report, measured, stableHtmlRows, htmlDir, jsDir)
    } catch {
      report.verdict = 'error'
      die('Required stable numeric budget evidence unavailable')
    }
  }
}

if (JSON_OUT) {
  console.log(
    JSON.stringify(
      {
        diagnostic_report: report,
        growth,
        totalRawKB: toKB(totalRaw),
        totalGzipKB: toKB(totalGzip),
        totalBrotliKB: toKB(totalBrotli),
        allRawKB: toKB(allRaw),
        allGzipKB: toKB(allGzip),
        allBrotliKB: toKB(allBrotli),
        deferredRawKB: toKB(deferredRaw),
        deferredGzipKB: toKB(deferredGzip),
        deferredBrotliKB: toKB(deferredBrotli),
        eagerRawKB: toKB(eager.raw),
        eagerGzipKB: toKB(eager.gzip),
        eagerBrotliKB: toKB(eager.brotli),
        eagerChunks: eagerChunkNames,
        eagerPage,
        eagerRequests,
        eagerRequestsPage,
        eagerRequestsByRoute: Object.fromEntries(
          [...eagerRequestBreaches].map(([routeKey, value]) => [routeKey, value.actual]),
        ),
        eagerPayloadRoutes: Object.fromEntries(
          [...payloadRouteCounts].map(([payloadName, value]) => [payloadName, value.routes]),
        ),
        eagerRouteVariants: activeRouteVariants.map((variant) => ({ route: toRouteKey(variant.route), chunk: variant.chunk })),
        eagerRouteVariantChoices: routeVariantChoices,
        forbiddenChunks: forbiddenChunkNames,
        forbiddenPayloads: Object.fromEntries(forbiddenPayloadFiles),
        ownerChunks: Object.fromEntries(
          [...ownerFiles].map(([key, { files: carriers }]) => {
            const c = chunks.get(key) || { raw: 0, gzip: 0, brotli: 0 }
            return [key, { files: carriers, rawKB: toKB(c.raw), gzipKB: toKB(c.gzip), brotliKB: toKB(c.brotli) }]
          }),
        ),
        chunkCount: chunks.size,
        breaches,
      },
      null,
      2,
    ),
  )
} else {
  console.log(`Bundle budget check — tolerance ±${budget.tolerancePct || 0}%`)
  const runtimeDrift = require('./ensure-node-version').describeRuntimeDrift()
  if (runtimeDrift) console.warn(`  warning: ${runtimeDrift.split('\n').join('\n    ')}`)
  console.log(
    `  release total: ${toKB(totalRaw)} KB raw / ${toKB(totalGzip)} KB gzip / ` +
      `${toKB(totalBrotli)} KB brotli (${chunks.size} chunks; deferred: ${toKB(deferredRaw)} KB raw / ` +
      `${toKB(deferredGzip)} KB gzip / ${toKB(deferredBrotli)} KB brotli)`,
  )
  if (eagerChunkNames.length) {
    console.log(
      `  eager (${eagerPage ? `worst HTML ${eagerPage}` : eagerChunkNames.join(' + ')}): ${toKB(eager.raw)} KB raw / ` +
        `${toKB(eager.gzip)} KB gzip / ${toKB(eager.brotli)} KB brotli`,
    )
  }
  for (const [routeKey, bytes] of eagerRouteBrotli) {
    if (exactBrotliBudget.routes.has(routeKey)) {
      console.log(`  eager (${routeKey}): ${bytes} B brotli (budget ${exactBrotliBudget.routes.get(routeKey)} B)`)
    } else {
      console.log(`  eager (${routeKey}): ${toKB(bytes)} KB brotli (budget ${eagerBrotliLimits.get(routeKey)} KB)`)
    }
  }
  for (const variant of routeVariantChoices) {
    console.log(
      `  eager route variant (${variant.route}): ${variant.choice === 'with-screen' ? 'WITH' : 'WITHOUT'} the ${variant.chunk} screen ` +
        `(${variant.reason}) — ceiling ${variant.maxRequests} requests / ${variant.maxBrotliKB} KB brotli` +
        (!budget.growthPolicy && variant.maxExtraFiles ? ` / ${variant.maxExtraFiles} files above all.maxFiles` : ''),
    )
  }
  for (const [name, bytes] of exactChunkBrotli) {
    const headroom = exactBrotliBudget.headroom.get(name)
    console.log(`  ${name} delivered: ${bytes} B brotli (budget ${exactBrotliBudget.chunks.get(name)} B${headroom ? ` + headroom ${headroom} B` : ''})`)
  }
  if (eagerRequests) {
    console.log(
      `  eager JS requests (worst HTML ${eagerRequestsPage}): ${eagerRequests}` +
        (budget?.eager?.maxRequests != null ? ` / ${budget.eager.maxRequests}` : ''),
    )
  }
  for (const [payloadName, { routes, total }] of payloadRouteCounts) {
    const max = budget?.eager?.payloadRoutes?.[payloadName]?.maxRoutes
    console.log(
      `  eager payload ${payloadName}: ${routes} / ${total} HTML routes` +
        (max != null ? ` (max ${max})` : ''),
    )
  }
  for (const [key, { files: carriers }] of ownerFiles) {
    const c = chunks.get(key)
    if (!c || !carriers.length) continue
    const row = budget.chunks[key]
    console.log(
      `  ${key} (${carriers.join(', ')}): ${sizeLabel(c)} ` +
        `(budget ${row.maxRawKB} / ${row.maxGzipKB} / ${row.maxBrotliKB} KB)`,
    )
  }
  if (growth?.metrics) {
    console.log(`  release growth: ${growth.epoch} / ${growth.variant} / anchor ${growth.anchor_sha}, expires in ${growth.expiry_days} days`)
    if (growth.expiry_days <= 14) console.warn('  ⚠ Review growth epoch renewal before expiry; consumed reserve is not replenished.')
    for (const [metric, row] of Object.entries(growth.metrics)) {
      console.log(`  ${metric}: delta ${row.delta}, remaining ${row.remaining} / limit ${row.limit}${row.warning ? ` ⚠ reserve ${row.warning}` : ''}`)
    }
  } else if (growth?.status === 'local-hard-check') {
    console.log('  Local hard-row check only; canonical growth verdict required before release.')
  }
  for (const { label, bytesLeft } of nearLimits) {
    console.log(`⚠️ near limit: ${label} — ${bytesLeft} B left (under ${NEAR_LIMIT_BYTES} B a Metro ID renumbering alone can flip it)`)
  }
  if (breaches.length === 0) {
    console.log('✓ all budgeted chunks within limits')
  } else {
    console.log(`✗ ${breaches.length} budget breach(es):`)
    for (const b of breaches) {
      // `missing`/`forbidden`/`attribution` — не размерные нарушения: у них нет ни actual, ни
      // budget, и общий формат печатал бы «undefined KB > undefined KB».
      if (b.missing || b.forbidden || b.attribution) {
        console.log(`  - ${b.label}`)
      } else if (exactBreaches.get(b.label)?.policy === 'exact_bytes') {
        console.log(`  - ${b.label}: ${b.actual} B > ${b.max} B (budget ${b.max} B)`)
      } else if (b.actual != null) {
        console.log(`  - ${b.label}: ${b.actual} > ${b.max} (budget ${b.max})`)
      } else {
        console.log(`  - ${b.label}: ${b.actualKB} KB > ${b.limitKB} KB (budget ${b.maxKB} KB)`)
      }
    }
  }
}

// Let Node finish writing the report to piped stdout before exiting.
process.exitCode = FAIL && breaches.length > 0 ? 1 : 0
