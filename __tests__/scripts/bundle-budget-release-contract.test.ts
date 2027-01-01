const fs = require('fs')
const path = require('path')
const { ensure } = require('./policy-test-utils')
const { makeTempDir, runNodeCli, runIsolatedGit } = require('./cli-test-utils')
const { readRouteVariants, variantChunkName } = require('../../scripts/lib/eagerRouteVariants')
const { ROUTE_EAGER_LAZY_SCREENS } = require('../../scripts/lib/granularChunkMerge')
const { createHash } = require('node:crypto')
const { FILE: MIGRATION_RECEIPT, CARRY_SCHEMA, readReviewedMigration } = require('../../scripts/lib/reviewedPerformanceBudgetMigration')

const { loadPolicy, loadReference, validateStandingCarry, inspectPortablePolicy } = require('../../scripts/lib/bundleGrowthPolicy')

const ROOT = path.resolve(process.cwd())
const packageJsonPath = path.join(ROOT, 'package.json')
const budgetPath = path.join(ROOT, 'config', 'bundle-budget.json')
const guardScriptPath = path.join(ROOT, 'scripts', 'guard-bundle-budget.js')
const contractTestPath = path.join(ROOT, '__tests__', 'scripts', 'bundle-budget-release-contract.test.ts')

type JsonRecord = Record<string, unknown>
type EagerRequestBudget = {
  maxRequests: number
  maxRequestsByRoute: Record<string, number>
}

const MAX_BUDGET_TOLERANCE_PCT = 5
// The prior ordinary pin remains available to exercise the exact legacy
// contract. The new ordinary pin is ratified only from the actually published
// v19 82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5 measured hard budget
// (SHA256 3ee4d058e449d3b542f78feff9f9c25e6e137edea41ea7e5a50281c1c464fe81).
// No new headroom; any later increase needs an independently reviewed migration.
const LEGACY_MAX_EAGER_BROTLI_KB = 690
const MAX_EAGER_BROTLI_KB = 715.3
const LEGACY_EAGER_REQUESTS: EagerRequestBudget = {
  maxRequests: 29, maxRequestsByRoute: {
    'index.html': 15, 'search.html': 13, 'map.html': 12, 'quests.html': 19,
    '(tabs)/travels/[param].html': 20, '(tabs)/profile.html': 28, '(tabs)/articles.html': 18,
    '(tabs)/roulette.html': 23, '(tabs)/trips/plan/[id].html': 24, '(tabs)/assistant.html': 10,
  },
}
const LEGACY_MEASURED_NAMED_PINS: Record<string, Record<string, number>> = {
  '__shared:quests-catalog': { maxGzipKB: 15, maxBrotliKB: 12.8 },
  '[param]': { maxGzipKB: 38.4, maxBrotliKB: 31.8 },
  NearTravelList: { maxRawKB: 16.7 },
}
const RATIFIED_MEASURED_NAMED_PINS: typeof LEGACY_MEASURED_NAMED_PINS = {
  '__shared:quests-catalog': { maxGzipKB: 15.4, maxBrotliKB: 13.2 },
  '[param]': { maxGzipKB: 38.5, maxBrotliKB: 32.1 },
  NearTravelList: { maxRawKB: 16.9 },
}
// #3316: the routes of the card. The worst-route ceiling above cannot see them
// (the home page is 214 KiB lighter), so each has its own.
const MAX_EAGER_ROUTE_BROTLI_KB: Record<string, number> = {
  'index.html': 469.3,
  '(tabs)/travels/[param].html': 558,
  // #3370: the build WITHOUT the assistant screen (production while the flag is off) — the not-found shell.
  '(tabs)/assistant.html': 394.3,
}
// #3370: /assistant delivers its lazy screen in its own <script> set, so the route has two builds. The rows
// of maxRequestsByRoute / maxBrotliKBByRoute hold the build without the screen; this variant holds the build
// that has it (prod-like build with the flag: 19 requests, 592698 B Brotli; no spare). The planner and the
// guard pick the rows from the build itself (scripts/lib/eagerRouteVariants.js). Exact match: a raise, another
// entry or a new variant has to change this literal.
const EAGER_ROUTE_VARIANTS: Record<string, { whenEntry: string; whenHtml: string; maxRequests: number; maxBrotliKB: number; maxExtraFiles: number }> = {
  '(tabs)/assistant.html': {
    whenEntry: 'components/screens/assistant/AssistantScreen.tsx',
    // The guard applies the variant only when the route's HTML renders the screen (broken gate #2738).
    whenHtml: 'data-testid="assistant-screen"',
    maxRequests: 21,
    maxBrotliKB: 578.9,
    // #3680: files the build with the screen may emit above all.maxFiles (296 against 284 measured on 20dd8ef4b).
    maxExtraFiles: 12,
  },
}
// Full delivery of the canonical SSR export, including the Metro runtime's
// fixed-length Brotli block. #3541 removes native manifest fields from web.
// The budget's measurementReference identifies the retained canonical probe.
const ENTRY_BROTLI_BYTES = 232423
// Owner decision 06.12.2026 (#3680): an explicit allowance above the measured entry
// pin. The pin still equals the reference measurement; the allowance is a separate
// reviewed value and changes only together with this constant.
const ENTRY_BROTLI_HEADROOM_BYTES = 512
const ENTRY_BROTLI_BASELINE_BYTES = 233211
const HOME_BROTLI_BYTES = 444122
const MAX_GLOBAL_REQUEST_SPARE_PCT = 5
const EAGER_REQUEST_PIN_START = '// bundle-budget-sync:eager-requests:start'
const EAGER_REQUEST_PIN_END = '// bundle-budget-sync:eager-requests:end'

// bundle-budget-sync:eager-requests:start
// {
//   "maxRequests": 32,
//   "maxRequestsByRoute": {
//     "index.html": 15,
//     "search.html": 13,
//     "map.html": 12,
//     "quests.html": 19,
//     "(tabs)/travels/[param].html": 20,
//     "(tabs)/profile.html": 32,
//     "(tabs)/articles.html": 19,
//     "(tabs)/roulette.html": 24,
//     "(tabs)/trips/plan/[id].html": 27,
//     "(tabs)/assistant.html": 10
//   }
// }
// bundle-budget-sync:eager-requests:end

const requireRecord = (value: unknown, label: string): JsonRecord => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as JsonRecord
}

const requireStringArray = (value: unknown, label: string): string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.length === 0)) {
    throw new Error(`${label} must be an array of non-empty strings.`)
  }
  if (new Set(value).size !== value.length) {
    throw new Error(`${label} must not contain duplicates.`)
  }
  return value
}

const requireBudgetNumber = (
  value: unknown,
  label: string,
  { integer = false, allowZero = false }: { integer?: boolean; allowZero?: boolean } = {},
): number => {
  const minimumOk = allowZero ? Number(value) >= 0 : Number(value) > 0
  if (typeof value !== 'number' || !Number.isFinite(value) || !minimumOk || (integer && !Number.isInteger(value))) {
    throw new Error(`${label} must be a finite ${integer ? 'integer ' : ''}${allowZero ? 'at least zero' : 'above zero'}.`)
  }
  return value
}

const readEagerRequestPin = (sourcePath: string): unknown => {
  const lines = fs.readFileSync(sourcePath, 'utf8').split(/\r?\n/)
  const startIndexes = lines.flatMap((line, index) => (line === EAGER_REQUEST_PIN_START ? [index] : []))
  const endIndexes = lines.flatMap((line, index) => (line === EAGER_REQUEST_PIN_END ? [index] : []))
  if (startIndexes.length !== 1 || endIndexes.length !== 1 || endIndexes[0] <= startIndexes[0] + 1) {
    throw new Error('bundle budget eager request pin markers must form exactly one non-empty ordered block.')
  }

  const payload = lines
    .slice(startIndexes[0] + 1, endIndexes[0])
    .map((line) => {
      if (!line.startsWith('// ')) {
        throw new Error('bundle budget eager request pin payload must contain JSON comment lines.')
      }
      return line.slice(3)
    })
    .join('\n')
  try {
    return JSON.parse(payload)
  } catch {
    throw new Error('bundle budget eager request pin payload must be valid JSON.')
  }
}

const validateEagerRequestBudget = (value: unknown, label: string): EagerRequestBudget => {
  const requestBudget = requireRecord(value, label)
  const maxRequests = requireBudgetNumber(requestBudget.maxRequests, `${label}.maxRequests`, {
    integer: true,
  })
  const routeBudgets = requireRecord(requestBudget.maxRequestsByRoute, `${label}.maxRequestsByRoute`)
  const routeEntries = Object.entries(routeBudgets)
  if (routeEntries.length === 0) {
    throw new Error(`${label}.maxRequestsByRoute must not be empty.`)
  }

  const maxRequestsByRoute = Object.fromEntries(
    routeEntries.map(([route, limit]) => {
      if (
        !route.endsWith('.html') ||
        route.startsWith('/') ||
        route.includes('\\') ||
        route.split('/').includes('..')
      ) {
        throw new Error(`${label} route must be a normalized relative .html path: ${route}.`)
      }
      const numericLimit = requireBudgetNumber(limit, `${label}.maxRequestsByRoute.${route}`, {
        integer: true,
      })
      if (numericLimit > maxRequests) {
        throw new Error(`${label} route ${route} must not exceed maxRequests.`)
      }
      return [route, numericLimit]
    }),
  )

  const highestRouteLimit = Math.max(...Object.values(maxRequestsByRoute))
  const fallbackSparePct = ((maxRequests - highestRouteLimit) / highestRouteLimit) * 100
  if (fallbackSparePct > MAX_GLOBAL_REQUEST_SPARE_PCT) {
    throw new Error(`${label}.maxRequests fallback spare must stay at or below 5%.`)
  }

  return { maxRequests, maxRequestsByRoute }
}

const sortedRecord = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)))

const normalizedRequestBudget = (budget: EagerRequestBudget) => ({
  maxRequests: budget.maxRequests,
  maxRequestsByRoute: Object.fromEntries(Object.entries(budget.maxRequestsByRoute).sort(([a], [b]) => a.localeCompare(b))),
})

// The literal pins below are the ordinary-release contract. The one reviewed
// measured migration is not a permanent update to these constants: accept its
// pins only after the actual committed source, old/new budget bytes and both
// immutable archived ordinary measurements have passed the production proof.
// Never infer authorization from a filesystem JSON file or a raised budget.
type VerifiedContractMigration = { oldBudget: JsonRecord; newBudget: JsonRecord; oldFingerprint: string; newFingerprint: string; sha256: string }
let checkedMigration: VerifiedContractMigration | null | undefined
const reviewedContractMigration = (): VerifiedContractMigration | null => {
  if (checkedMigration !== undefined) return checkedMigration
  const receiptPath = path.join(ROOT, MIGRATION_RECEIPT)
  const tracked = runIsolatedGit(['ls-tree', '-z', 'HEAD', '--', MIGRATION_RECEIPT], ROOT)
  ensure(tracked.status === 0, 'Unable to inspect committed performance migration.')
  let local = false
  try { const stat = fs.lstatSync(receiptPath); ensure(stat.isFile() && fs.realpathSync(receiptPath) === path.resolve(receiptPath), 'Invalid performance migration receipt file.'); local = true }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
  ensure((tracked.stdout.length > 0) === local, 'Performance migration receipt must be committed and present.')
  const revision = runIsolatedGit(['rev-parse', 'HEAD'], ROOT)
  ensure(revision.status === 0 && /^[a-f0-9]{40}$/.test(revision.stdout.trim()), 'Invalid performance migration revision.')
  const head = revision.stdout.trim()
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  const actualBudgetBytes = fs.readFileSync(budgetPath)
  let verified = local ? readReviewedMigration(ROOT, head) as VerifiedContractMigration | null : null
  let schema: string | undefined
  if (local) {
    if (!verified) throw new Error('Unverified performance migration.')
    const bytes = fs.readFileSync(receiptPath)
    ensure(hash(bytes) === verified.sha256 && hash(actualBudgetBytes) === verified.newFingerprint,
      'Performance migration receipt/config does not match the verified committed bytes.')
    schema = JSON.parse(bytes.toString('utf8')).schema
  }

  // A carry (active v4 or ordinary release after v4) is not another budget
  // decision. Recover the one original standing grant through both authenticated
  // portable accepted references. Never accept a current config as its own pin.
  if (!local || schema === CARRY_SCHEMA) {
    const policy = loadPolicy(ROOT)
    const variants = ['assistant-off', 'assistant-on']
    const anchors = variants.map(variant => policy.anchors[variant])
    if (anchors.some(anchor => anchor.standing_receipt_sha256 !== undefined) || schema === CARRY_SCHEMA) {
      const first = anchors[0]
      ensure(anchors.every(anchor => anchor.source_sha === first.source_sha &&
        anchor.standing_receipt_sha256 === first.standing_receipt_sha256) &&
        /^[a-f0-9]{64}$/.test(first.standing_receipt_sha256), 'Mismatched standing references.')
      ensure(variants.every((variant, i) => validateStandingCarry(ROOT, anchors[i], loadReference(ROOT, anchors[i], variant), variant)),
        'Unverified accepted standing references.')
      ensure(inspectPortablePolicy(ROOT, JSON.parse(actualBudgetBytes.toString('utf8'))).length === variants.length,
        'Unverified portable standing policy.')
      const accepted = readReviewedMigration(ROOT, first.source_sha) as VerifiedContractMigration | null
      if (!accepted) throw new Error('Unverified accepted standing migration.')
      ensure(accepted.sha256 === first.standing_receipt_sha256 &&
        accepted.newFingerprint === hash(actualBudgetBytes) &&
        (!verified || verified.oldFingerprint === accepted.newFingerprint && verified.newFingerprint === accepted.newFingerprint),
        'Standing carry must preserve the exact accepted hard budget.')
      verified = accepted
    }
  }
  if (!verified) { checkedMigration = null; return null }
  const oldEager = requireRecord(verified.oldBudget.eager, 'reviewed previous eager budget')
  const oldRequests = validateEagerRequestBudget(oldEager, 'reviewed previous eager budget')
  const literalRequests = validateEagerRequestBudget(readEagerRequestPin(contractTestPath), 'committed eager request pin')
  ensure(requireBudgetNumber(oldEager.maxBrotliKB, 'reviewed previous eager maxBrotliKB') <= MAX_EAGER_BROTLI_KB &&
    JSON.stringify(normalizedRequestBudget(oldRequests)) === JSON.stringify(normalizedRequestBudget(literalRequests)),
    'Reviewed migration must start from the literal previous eager contract.')
  const oldChunks = requireRecord(verified.oldBudget.chunks, 'reviewed previous named budget')
  for (const [chunk, metrics] of Object.entries(RATIFIED_MEASURED_NAMED_PINS)) {
    for (const [metric, ceiling] of Object.entries(metrics)) {
      ensure(requireBudgetNumber(requireRecord(oldChunks[chunk], chunk)[metric], metric) <= ceiling,
        'Reviewed migration must start from the literal previous named contract.')
    }
  }
  checkedMigration = verified
  return checkedMigration
}

const validateCommittedBudget = (configPath: string, pinSourcePath = contractTestPath, useReviewedMigration = true, era: 'ordinary' | 'legacy' = 'ordinary'): JsonRecord => {
  const budget = requireRecord(JSON.parse(fs.readFileSync(configPath, 'utf8')), 'bundle budget')
  const tolerancePct = requireBudgetNumber(
    budget.tolerancePct,
    'bundle budget.tolerancePct',
    { allowZero: true },
  )
  if (tolerancePct > MAX_BUDGET_TOLERANCE_PCT) {
    throw new Error(`bundle budget.tolerancePct must stay at or below ${MAX_BUDGET_TOLERANCE_PCT}%.`)
  }

  const forbiddenChunks = requireStringArray(budget.forbiddenChunks, 'bundle budget.forbiddenChunks')
  if (forbiddenChunks.length !== 1 || forbiddenChunks[0] !== '__common') {
    throw new Error('bundle budget.forbiddenChunks must keep __common as its only forbidden chunk.')
  }
  const forbiddenPayloads = requireRecord(budget.forbiddenPayloads, 'bundle budget.forbiddenPayloads')
  for (const [name, expected] of Object.entries({
    expoVideo: ['clearVideoCacheAsync', 'mountVideoView', 'useVideoPlayer'],
    expoImageManipulator: ['manipulateAsync', 'ImageManipulatorContext'],
  })) {
    const spec = requireRecord(forbiddenPayloads[name], `bundle budget.forbiddenPayloads.${name}`)
    const markers = requireStringArray(spec.markers, `bundle budget.forbiddenPayloads.${name}.markers`)
    if (expected.some((marker) => !markers.includes(marker))) {
      throw new Error(`bundle budget.forbiddenPayloads.${name} must retain native SDK absence markers.`)
    }
  }
  if (Object.prototype.hasOwnProperty.call(requireRecord(budget.chunks, 'bundle budget.chunks'), 'index:expo-video')) {
    throw new Error('native expo-video must keep the zero-payload rule instead of a byte allowance.')
  }
  const entry = requireRecord(requireRecord(budget.chunks, 'bundle budget.chunks').entry, 'bundle budget.chunks.entry')
  if (entry.maxBrotliBytes !== ENTRY_BROTLI_BYTES) {
    throw new Error('bundle budget entry exact Brotli bytes must match the committed measured pin.')
  }
  if (Object.prototype.hasOwnProperty.call(entry, 'maxBrotliKB')) {
    throw new Error('bundle budget exact entry must not configure legacy Brotli mode.')
  }
  if (entry.brotliHeadroomBytes !== ENTRY_BROTLI_HEADROOM_BYTES) {
    throw new Error('bundle budget entry Brotli headroom must match the committed owner-approved allowance.')
  }
  for (const [name, row] of Object.entries(requireRecord(budget.chunks, 'bundle budget.chunks'))) {
    if (name !== 'entry' && row && Object.prototype.hasOwnProperty.call(row, 'brotliHeadroomBytes')) {
      throw new Error(`bundle budget Brotli headroom is approved for entry only: chunks.${name}.`)
    }
  }

  const eager = requireRecord(budget.eager, 'bundle budget.eager')
  const exactRoutes = requireRecord(eager.maxBrotliBytesByRoute, 'bundle budget.eager.maxBrotliBytesByRoute')
  if (exactRoutes['index.html'] !== HOME_BROTLI_BYTES) {
    throw new Error('bundle budget home exact Brotli bytes must match the committed measured pin.')
  }
  require('../../scripts/lib/productionBundleEvidence').validateCalibrationReference(budget.measurementReference, budget)
  const eagerChunks = requireStringArray(eager.chunks, 'bundle budget.eager.chunks')
  if (eagerChunks.length !== 2 || eagerChunks[0] !== 'entry' || eagerChunks[1] !== '__expo-metro-runtime') {
    throw new Error('bundle budget.eager.chunks must keep entry and __expo-metro-runtime.')
  }
  if (eager.htmlRoutes !== true) {
    throw new Error('bundle budget.eager.htmlRoutes must stay enabled.')
  }

  const verified = era === 'ordinary' && useReviewedMigration && pinSourcePath === contractTestPath ? reviewedContractMigration() : null
  const reviewedEager = verified ? requireRecord(verified.newBudget.eager, 'reviewed measured eager budget') : null
  const eagerCeiling = reviewedEager ? requireBudgetNumber(reviewedEager.maxBrotliKB, 'reviewed measured eager maxBrotliKB') : era === 'legacy' ? LEGACY_MAX_EAGER_BROTLI_KB : MAX_EAGER_BROTLI_KB
  const eagerBrotliKB = requireBudgetNumber(eager.maxBrotliKB, 'bundle budget.eager.maxBrotliKB')
  if (eagerBrotliKB > eagerCeiling) {
    throw new Error(`bundle budget.eager.maxBrotliKB must stay at or below ${eagerCeiling} KiB.`)
  }
  const routeBrotli = requireRecord(eager.maxBrotliKBByRoute, 'bundle budget.eager.maxBrotliKBByRoute')
  for (const [route, ceiling] of Object.entries(MAX_EAGER_ROUTE_BROTLI_KB)) {
    const limit = requireBudgetNumber(routeBrotli[route], `bundle budget.eager.maxBrotliKBByRoute.${route}`)
    if (limit > ceiling || limit > eagerBrotliKB) {
      throw new Error(`bundle budget.eager.maxBrotliKBByRoute.${route} must stay at or below ${Math.min(ceiling, eagerBrotliKB)} KiB.`)
    }
  }
  const variants = readRouteVariants(eager) as { route: string; whenEntry: string; whenHtml: string; maxRequests: number; maxBrotliKB: number; maxExtraFiles: number }[]
  const committedVariants = Object.fromEntries(variants.map(({ route, whenEntry, whenHtml, maxRequests, maxBrotliKB, maxExtraFiles }) =>
    [route, { whenEntry, whenHtml, maxRequests, maxBrotliKB, maxExtraFiles }]))
  if (JSON.stringify(sortedRecord(committedVariants)) !== JSON.stringify(sortedRecord(EAGER_ROUTE_VARIANTS))) {
    throw new Error('bundle budget.eager.routeVariants must match the committed test pin exactly.')
  }
  const eagerTolerancePct = requireBudgetNumber(
    eager.tolerancePct,
    'bundle budget.eager.tolerancePct',
    { allowZero: true },
  )
  if (eagerTolerancePct !== 0) {
    throw new Error('bundle budget.eager.tolerancePct must stay at zero.')
  }

  const configuredRequests = validateEagerRequestBudget(eager, 'bundle budget.eager')
  const committedRequests = validateEagerRequestBudget(
    reviewedEager ?? (era === 'legacy' ? LEGACY_EAGER_REQUESTS : readEagerRequestPin(pinSourcePath)),
    'committed eager request pin',
  )
  if (
    JSON.stringify(normalizedRequestBudget(configuredRequests)) !==
    JSON.stringify(normalizedRequestBudget(committedRequests))
  ) {
    throw new Error('bundle budget eager request limits must match the committed test pin exactly.')
  }

  // Enforce independently pinned named hard rows on real/legacy contract
  // inputs, not the isolated --update fixture whose fake bundle lacks files.
  if (pinSourcePath === contractTestPath) {
    const pins = era === 'legacy' ? LEGACY_MEASURED_NAMED_PINS : RATIFIED_MEASURED_NAMED_PINS
    const chunks = requireRecord(budget.chunks, 'bundle budget.chunks')
    const reviewedChunks = verified ? requireRecord(verified.newBudget.chunks, 'reviewed measured named budget') : null
    if (reviewedChunks && verified) {
      const oldChunks = requireRecord(verified.oldBudget.chunks, 'reviewed previous named budget')
      for (const [chunk, value] of Object.entries(reviewedChunks)) {
        const oldRow = requireRecord(oldChunks[chunk], `previous ${chunk}`)
        const newRow = requireRecord(value, `reviewed ${chunk}`)
        for (const metric of ['maxRawKB', 'maxGzipKB', 'maxBrotliKB']) {
          if (typeof oldRow[metric] === 'number' && newRow[metric] !== oldRow[metric]) {
            const ceiling = requireBudgetNumber(newRow[metric], `reviewed ${chunk}.${metric}`)
            const row = requireRecord(chunks[chunk], `bundle budget.chunks.${chunk}`)
            if (requireBudgetNumber(row[metric], `bundle budget.chunks.${chunk}.${metric}`) > ceiling) {
              throw new Error(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${ceiling} KiB.`)
            }
          }
        }
      }
    }
    for (const [chunk, fields] of Object.entries(pins)) {
      const row = requireRecord(chunks[chunk], `bundle budget.chunks.${chunk}`)
      for (const [metric, pin] of Object.entries(fields)) {
        const ceiling = reviewedChunks ? requireBudgetNumber(requireRecord(reviewedChunks[chunk], `reviewed ${chunk}`)[metric], `reviewed ${chunk}.${metric}`) : pin
        if (requireBudgetNumber(row[metric], `bundle budget.chunks.${chunk}.${metric}`) > ceiling) {
          throw new Error(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${ceiling} KiB.`)
        }
      }
    }
  }
  return budget
}

describe('bundle budget release contract', () => {
  it('checks the completed production client before compression and publication', () => {
    const source = fs.readFileSync(path.join(ROOT, 'build-prod.sh'), 'utf8')
    const invocation = 'node scripts/guard-bundle-budget.js --fail --report'
    const guard = source.indexOf(invocation)
    expect(guard).toBeGreaterThan(source.indexOf('node scripts/postprocess-route-shells.js --dist'))
    expect(guard).toBeLessThan(source.indexOf('node scripts/precompress-static-assets.js "dist/$ENV"'))
    expect(guard).toBeLessThan(source.indexOf('stage "выкат: заливка и печать релиза"'))
    const productionBlock = source.lastIndexOf('if [[ "$ENV" == "prod" ]]; then', guard)
    expect(productionBlock).toBeGreaterThan(0)
    expect(source.slice(productionBlock, guard)).not.toMatch(/^fi\s*$/m)
    expect(source).toContain('BUNDLE_BUDGET_JS_DIR="$PWD/dist/$ENV/_expo/static/js/web" \\\n    BUNDLE_BUDGET_HTML_DIR="$PWD/dist/$ENV" \\\n    ' + invocation)
  })

  it('keeps release:check wired to reject structural failures after the production web build', () => {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'))
    const releaseCheck = packageJson?.scripts?.['release:check']

    ensure(typeof releaseCheck === 'string' && releaseCheck.length > 0, 'Missing scripts.release:check.')

    const buildIndex = releaseCheck.indexOf('build:web:prod')
    const eagerGuardIndex = releaseCheck.indexOf('guard:eager-web:fail')
    const budgetGuardIndex = releaseCheck.indexOf('guard:bundle-budget:fail')

    ensure(buildIndex >= 0, 'scripts.release:check must run build:web:prod.')
    ensure(eagerGuardIndex >= 0, 'scripts.release:check must run guard:eager-web:fail.')
    ensure(budgetGuardIndex >= 0, 'scripts.release:check must run guard:bundle-budget:fail.')
    expect(releaseCheck).toContain('guard:bundle-budget:fail --local-hard-check && yarn run guard:bundle-budget:variants')
    expect(fs.readFileSync(path.join(ROOT,'build-prod.sh'),'utf8')).not.toContain('--local-hard-check')
    ensure(
      buildIndex < eagerGuardIndex && eagerGuardIndex < budgetGuardIndex,
      'scripts.release:check must run eager and bundle budget guards after build:web:prod.',
    )
  })

  it.each(['entry', 'home'])('rejects one-byte relaxation of the measured %s ceiling', (target) => {
    const tmpDir = makeTempDir('bundle-measured-byte-pin-')
    try {
      const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'))
      expect(ENTRY_BROTLI_BYTES).toBeLessThan(ENTRY_BROTLI_BASELINE_BYTES)
      expect(HOME_BROTLI_BYTES).toBeLessThan(481252)
      if (target === 'entry') budget.chunks.entry.maxBrotliBytes += 1
      else budget.eager.maxBrotliBytesByRoute['index.html'] += 1
      const changed = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(changed, JSON.stringify(budget))
      expect(() => validateCommittedBudget(changed)).toThrow('exact Brotli bytes must match the committed measured pin')
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
  })

  it('keeps the entry pin plus its explicit headroom below the recorded baseline (#3680)', () => {
    const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'))
    expect(budget.chunks.entry.maxBrotliBytes).toBe(ENTRY_BROTLI_BYTES)
    expect(budget.chunks.entry.brotliHeadroomBytes).toBe(ENTRY_BROTLI_HEADROOM_BYTES)
    expect(ENTRY_BROTLI_BYTES + ENTRY_BROTLI_HEADROOM_BYTES).toBeLessThan(ENTRY_BROTLI_BASELINE_BYTES)
    // The allowance is not folded into the pin: the reference still names the measured bytes.
    expect(budget.measurementReference.entry_full_brotli_bytes).toBe(ENTRY_BROTLI_BYTES)
    // The home route pin keeps no allowance.
    expect(budget.eager).not.toHaveProperty('brotliHeadroomBytes')
  })

  it.each([
    ['one byte more', (entry: Record<string, unknown>) => { entry.brotliHeadroomBytes = ENTRY_BROTLI_HEADROOM_BYTES + 1 }],
    ['removed', (entry: Record<string, unknown>) => { delete entry.brotliHeadroomBytes }],
  ])('rejects a changed entry headroom: %s', (_name, change) => {
    const tmpDir = makeTempDir('bundle-entry-headroom-')
    try {
      const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'))
      change(budget.chunks.entry)
      const changed = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(changed, JSON.stringify(budget))
      expect(() => validateCommittedBudget(changed)).toThrow('entry Brotli headroom must match the committed owner-approved allowance')
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
  })

  it('rejects a headroom on any chunk other than entry', () => {
    const tmpDir = makeTempDir('bundle-other-headroom-')
    try {
      const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'))
      budget.chunks['index:home'].brotliHeadroomBytes = 1
      const changed = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(changed, JSON.stringify(budget))
      expect(() => validateCommittedBudget(changed)).toThrow('Brotli headroom is approved for entry only: chunks.index:home')
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
  })

  describe('route that delivers its lazy screen: one pin per build (#3370)', () => {
    const ASSISTANT = '(tabs)/assistant.html'
    const validationError = (change: (eager: Record<string, Record<string, unknown>>) => void): string => {
      const tmpDir = makeTempDir('bundle-route-variant-pin-')
      try {
        const budget = JSON.parse(fs.readFileSync(budgetPath, 'utf8'))
        change(budget.eager)
        const changed = path.join(tmpDir, 'budget.json')
        fs.writeFileSync(changed, JSON.stringify(budget))
        validateCommittedBudget(changed)
        return ''
      } catch (error) {
        return (error as Error).message
      } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
    }

    it('pins both builds of /assistant: 10 requests / 394.3 KiB without the screen, 21 / 578.9 and 12 more files with it', () => {
      const eager = requireRecord(validateCommittedBudget(budgetPath).eager, 'bundle budget.eager')
      expect(requireRecord(eager.maxRequestsByRoute, 'requests')[ASSISTANT]).toBe(10)
      expect(requireRecord(eager.maxBrotliKBByRoute, 'bytes')[ASSISTANT]).toBe(394.3)
      expect(requireRecord(eager.routeVariants, 'variants')[ASSISTANT]).toEqual(
        { whenEntry: 'components/screens/assistant/AssistantScreen.tsx', whenHtml: 'data-testid="assistant-screen"', maxRequests: 21, maxBrotliKB: 578.9, maxExtraFiles: 12 },
      )
    })

    it.each<[string, (eager: Record<string, Record<string, unknown>>) => void, string]>([
      ['one more request with the screen', (eager) => { (eager.routeVariants[ASSISTANT] as { maxRequests: number }).maxRequests += 1 }, 'routeVariants must match the committed test pin exactly'],
      ['0.1 KiB more with the screen', (eager) => { (eager.routeVariants[ASSISTANT] as { maxBrotliKB: number }).maxBrotliKB = 579 }, 'routeVariants must match the committed test pin exactly'],
      ['one more file with the screen', (eager) => { (eager.routeVariants[ASSISTANT] as { maxExtraFiles: number }).maxExtraFiles += 1 }, 'routeVariants must match the committed test pin exactly'],
      ['a file allowance that is not a count', (eager) => { (eager.routeVariants[ASSISTANT] as { maxExtraFiles: number }).maxExtraFiles = -1 }, 'maxExtraFiles must be a non-negative integer'],
      ['the file allowance removed', (eager) => { delete (eager.routeVariants[ASSISTANT] as { maxExtraFiles?: number }).maxExtraFiles }, 'must define exactly'],
      ['another entry choosing the variant', (eager) => { (eager.routeVariants[ASSISTANT] as { whenEntry: string }).whenEntry = 'components/screens/NotFoundContent.tsx' }, 'routeVariants must match the committed test pin exactly'],
      ['a variant for another route', (eager) => { eager.routeVariants['(tabs)/travels/[param].html'] = { whenEntry: 'components/screens/assistant/AssistantScreen.tsx', whenHtml: 'data-testid="assistant-screen"', maxRequests: 27, maxBrotliKB: 690, maxExtraFiles: 0 } }, 'routeVariants must match the committed test pin exactly'],
      ['another screen marker', (eager) => { (eager.routeVariants[ASSISTANT] as { whenHtml: string }).whenHtml = '<html' }, 'routeVariants must match the committed test pin exactly'],
      ['the variant removed', (eager) => { delete (eager as Record<string, unknown>).routeVariants }, 'routeVariants must match the committed test pin exactly'],
      ['one more request without the screen', (eager) => { eager.maxRequestsByRoute[ASSISTANT] = 11 }, 'eager request limits must match the committed test pin exactly'],
      ['0.1 KiB more without the screen', (eager) => { eager.maxBrotliKBByRoute[ASSISTANT] = 394.4 }, `maxBrotliKBByRoute.${ASSISTANT} must stay at or below 394.3 KiB`],
      ['the base request row removed', (eager) => { delete eager.maxRequestsByRoute[ASSISTANT] }, `${ASSISTANT} needs its maxRequestsByRoute row`],
    ])('rejects %s', (_label, change, message) => {
      expect(validationError(() => {})).toBe('')
      expect(validationError(change)).toContain(message)
    })

    it('declares a variant for every route that delivers a lazy screen, and no other', () => {
      const declared = (readRouteVariants(JSON.parse(fs.readFileSync(budgetPath, 'utf8')).eager) as { route: string; whenEntry: string }[])
        .map(({ route, whenEntry }) => [route, whenEntry])
      const delivered = (ROUTE_EAGER_LAZY_SCREENS as [string, string][])
        .map(([route, screen]) => [path.posix.relative('app', route).replace(/\.[jt]sx?$/, '.html'), screen])
      expect(declared).toEqual(delivered)
    })

    // The guard and the planner choose the rows from the build itself; here the facts are the screen chunk and
    // the screen in the route's HTML. A chunk next to the not-found route (broken compile gate, #2738, or
    // EXPO_PUBLIC_AI_ASSISTANT=0, which Metro compiles in) keeps the rows of the build without the screen.
    it.each([
      { screen: false, rendered: false, scripts: 10, warning: false },
      { screen: false, rendered: false, scripts: 11, warning: true },
      { screen: true, rendered: true, scripts: 21, warning: false },
      { screen: true, rendered: true, scripts: 22, warning: true },
      { screen: true, rendered: false, scripts: 21, warning: true },
    ])('guard: screen chunk = $screen, screen in HTML = $rendered, $scripts scripts on /assistant -> request warning = $warning', ({ screen, rendered, scripts, warning }) => {
      const tmpDir = makeTempDir('bundle-route-variant-guard-')
      try {
        const committed = requireRecord(JSON.parse(fs.readFileSync(budgetPath, 'utf8')).eager, 'bundle budget.eager')
        const variant = EAGER_ROUTE_VARIANTS[ASSISTANT]
        const jsDir = path.join(tmpDir, 'js')
        const htmlDir = path.join(tmpDir, 'html')
        fs.mkdirSync(jsDir)
        fs.mkdirSync(htmlDir)
        // The screen chunk is one of the route's scripts when the build has it.
        const names = Array.from({ length: scripts }, (_, index) =>
          screen && index === 0 ? `${variantChunkName(variant.whenEntry)}-0123abcd.js` : `part${index}-0123abcd.js`)
        for (const name of names) fs.writeFileSync(path.join(jsDir, name), `globalThis.${name.replace(/\W/g, '_')}=1;`)
        const body = rendered ? `<div ${variant.whenHtml}></div>` : '<div data-testid="not-found"></div>'
        fs.writeFileSync(path.join(htmlDir, 'assistant.html'), body + names.map((name) => `<script src="/_expo/static/js/web/${name}" defer></script>`).join(''))
        const testBudgetPath = path.join(tmpDir, 'budget.json')
        fs.writeFileSync(testBudgetPath, JSON.stringify({
          tolerancePct: 0,
          chunks: {},
          eager: {
            htmlRoutes: true, chunks: [], tolerancePct: 0, maxRequests: committed.maxRequests, maxBrotliKB: committed.maxBrotliKB,
            maxRequestsByRoute: { [ASSISTANT]: requireRecord(committed.maxRequestsByRoute, 'requests')[ASSISTANT] },
            maxBrotliKBByRoute: { [ASSISTANT]: requireRecord(committed.maxBrotliKBByRoute, 'bytes')[ASSISTANT] },
            routeVariants: committed.routeVariants,
          },
        }))
        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir, BUNDLE_BUDGET_HTML_DIR: htmlDir, BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })
        const output = JSON.parse(result.stdout)
        expect(output.breaches).toEqual([])
        expect(output.diagnostic_report.verdict).toBe('pass')
        expect(output.diagnostic_report.warnings ?? []).toEqual(output.warnings ?? [])
        expect(output.eagerRouteVariants).toEqual(screen && rendered ? [{ route: 'assistant.html', chunk: 'AssistantScreen' }] : [])
        // #3479: the guard names the chosen ceiling for every declared variant, also when the variant is off.
        const withScreen = screen && rendered
        expect(output.eagerRouteVariantChoices).toEqual([{
          route: 'assistant.html',
          chunk: 'AssistantScreen',
          choice: withScreen ? 'with-screen' : 'without-screen',
          reason: withScreen ? 'chunk in the build and screen in the route HTML' : screen ? 'chunk in the build, screen not in the route HTML' : 'no chunk in the build',
          maxRequests: withScreen ? variant.maxRequests : 10,
          maxBrotliKB: withScreen ? variant.maxBrotliKB : requireRecord(committed.maxBrotliKBByRoute, 'bytes')[ASSISTANT],
          // #3680: the file allowance belongs to the build that renders the screen, like the two eager rows.
          maxExtraFiles: withScreen ? variant.maxExtraFiles : 0,
        }])
        // The same choice is a line of the text report - the one a deploy log keeps.
        const text = runNodeCli([guardScriptPath], { BUNDLE_BUDGET_JS_DIR: jsDir, BUNDLE_BUDGET_HTML_DIR: htmlDir, BUNDLE_BUDGET_CONFIG: testBudgetPath }).stdout
        expect(text).toContain(`eager route variant (assistant.html): ${withScreen ? 'WITH' : 'WITHOUT'} the AssistantScreen screen`)
        expect(text).toContain(`ceiling ${withScreen ? variant.maxRequests : 10} requests`)
        expect(output.warnings ?? []).toEqual(warning
          ? [{ label: 'EAGER (requests, assistant.html)', actual: scripts, limit: withScreen ? variant.maxRequests : 10, unit: 'count' }]
          : [])
        expect(result.status).toBe(0)
      } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
    })
  })

  it('delivers the complete JSON report through a pipe when it exceeds 8192 bytes', () => {
    const tmpDir = makeTempDir('bundle-budget-large-report-')
    try {
      const files = Array.from({ length: 64 }, (_, index) => `part${index}-0123abcd.js`)
      for (const file of files) fs.writeFileSync(path.join(tmpDir, file), 'globalThis.part = 1;')
      const configPath = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(configPath, JSON.stringify({ tolerancePct: 0, chunks: {} }))

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: tmpDir,
        BUNDLE_BUDGET_CONFIG: configPath,
      })
      expect(result.status).toBe(0)
      expect(Buffer.byteLength(result.stdout)).toBeGreaterThan(8192)
      const report = JSON.parse(result.stdout)
      expect(Object.keys(report.diagnostic_report.measurements.files).sort()).toEqual(files.sort())
      expect(report.breaches).toEqual([])
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
  })

  it('never accepts a larger eager/request ceiling from a budget file alone, including after a reviewed migration', () => {
    const current = validateCommittedBudget(budgetPath)
    const verified = reviewedContractMigration()
    const tmpDir = makeTempDir('bundle-reviewed-only-pin-')
    try {
      const file = path.join(tmpDir, 'budget.json')
      const budget = JSON.parse(JSON.stringify(current))
      budget.eager.maxBrotliKB = Math.max(MAX_EAGER_BROTLI_KB, budget.eager.maxBrotliKB) + 0.1
      fs.writeFileSync(file, JSON.stringify(budget))
      expect(() => validateCommittedBudget(file)).toThrow('bundle budget.eager.maxBrotliKB must stay at or below')
      expect(() => validateCommittedBudget(file, contractTestPath, false)).toThrow(`bundle budget.eager.maxBrotliKB must stay at or below ${MAX_EAGER_BROTLI_KB} KiB`)
      const wrongRequests = JSON.parse(JSON.stringify(current))
      wrongRequests.eager.maxRequestsByRoute['search.html'] += 1
      fs.writeFileSync(file, JSON.stringify(wrongRequests))
      expect(() => validateCommittedBudget(file)).toThrow('eager request limits must match the committed test pin exactly')
      if (verified) {
        fs.writeFileSync(file, JSON.stringify(verified.oldBudget))
        expect(() => validateCommittedBudget(file, contractTestPath, false)).not.toThrow()
      }
    } finally { fs.rmSync(tmpDir, { recursive: true, force: true }) }
  })

  it('keeps historical v19 named pins strict and rejects +0.1 over any verified current pin', () => {
    const budget = validateCommittedBudget(budgetPath)
    const verified = reviewedContractMigration()
    const historical = verified?.oldBudget ?? budget
    const tmp = makeTempDir('bundle-ratified-named-pins-')
    try {
      const file = path.join(tmp, 'budget.json')
      for (const [chunk, metrics] of Object.entries(RATIFIED_MEASURED_NAMED_PINS)) {
        for (const [metric, ceiling] of Object.entries(metrics)) {
          const changed = JSON.parse(JSON.stringify(historical))
          expect(changed.chunks[chunk][metric]).toBeLessThanOrEqual(ceiling)
          changed.chunks[chunk][metric] = ceiling + 0.1
          fs.writeFileSync(file, JSON.stringify(changed))
          expect(() => validateCommittedBudget(file, contractTestPath, false)).toThrow(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${ceiling} KiB`)
          const current = JSON.parse(JSON.stringify(budget))
          const currentCeiling = verified
            ? requireBudgetNumber(requireRecord(requireRecord(verified.newBudget.chunks, 'verified chunks')[chunk], chunk)[metric], metric)
            : ceiling
          expect(current.chunks[chunk][metric]).toBeLessThanOrEqual(currentCeiling)
          current.chunks[chunk][metric] = currentCeiling + 0.1
          fs.writeFileSync(file, JSON.stringify(current))
          expect(() => validateCommittedBudget(file)).toThrow(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${currentCeiling} KiB`)
        }
      }
      if (verified) {
        const oldChunks = requireRecord(verified.oldBudget.chunks, 'previous chunks')
        const newChunks = requireRecord(verified.newBudget.chunks, 'verified chunks')
        for (const [chunk, value] of Object.entries(newChunks)) {
          const before = requireRecord(oldChunks[chunk], chunk)
          for (const [metric, ceiling] of Object.entries(requireRecord(value, chunk))) {
            if (!['maxRawKB', 'maxGzipKB', 'maxBrotliKB'].includes(metric) || typeof ceiling !== 'number' || typeof before[metric] !== 'number' || before[metric] === ceiling) continue
            const current = JSON.parse(JSON.stringify(budget))
            current.chunks[chunk][metric] = ceiling + 0.1
            fs.writeFileSync(file, JSON.stringify(current))
            expect(() => validateCommittedBudget(file)).toThrow(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${ceiling} KiB`)
          }
        }
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })

  it('keeps the pre-v19 historical 690, request and named rows strict', () => {
    const legacy = JSON.parse(JSON.stringify(validateCommittedBudget(budgetPath)))
    legacy.eager.maxBrotliKB = LEGACY_MAX_EAGER_BROTLI_KB
    Object.assign(legacy.eager, LEGACY_EAGER_REQUESTS)
    for (const [chunk, fields] of Object.entries(LEGACY_MEASURED_NAMED_PINS)) Object.assign(legacy.chunks[chunk], fields)
    const tmp = makeTempDir('bundle-historical-hard-pins-')
    try {
      const file = path.join(tmp, 'budget.json')
      const check = () => validateCommittedBudget(file, contractTestPath, false, 'legacy')
      fs.writeFileSync(file, JSON.stringify(legacy)); expect(check).not.toThrow()
      const changed = JSON.parse(JSON.stringify(legacy)); changed.eager.maxBrotliKB += 0.1
      fs.writeFileSync(file, JSON.stringify(changed)); expect(check).toThrow('must stay at or below 690 KiB')
      changed.eager.maxBrotliKB = LEGACY_MAX_EAGER_BROTLI_KB; changed.eager.maxRequestsByRoute['search.html'] += 1
      fs.writeFileSync(file, JSON.stringify(changed)); expect(check).toThrow('eager request limits must match the committed test pin exactly')
      for (const [chunk, metrics] of Object.entries(LEGACY_MEASURED_NAMED_PINS)) {
        for (const [metric, ceiling] of Object.entries(metrics)) {
          const named = JSON.parse(JSON.stringify(legacy)); named.chunks[chunk][metric] = ceiling + 0.1
          fs.writeFileSync(file, JSON.stringify(named)); expect(check).toThrow(`bundle budget.chunks.${chunk}.${metric} must stay at or below ${ceiling} KiB`)
        }
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  })

  it('keeps the committed bundle budget spare at or below five percent', () => {
    const currentBudget = validateCommittedBudget(budgetPath)
    // The historical updater fixture exercises the ordinary literal pins,
    // never a reviewed migration receipt or an enrolled production config.
    const budget = reviewedContractMigration()?.oldBudget ?? currentBudget
    const tmpDir = makeTempDir('metravel-bundle-budget-contract-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const mutatedBudgetPath = path.join(tmpDir, 'bundle-budget.json')
      const updatedContractPath = path.join(tmpDir, 'bundle-budget-release-contract.test.ts')
      const mutatedBudget = JSON.parse(JSON.stringify(budget)) as JsonRecord
      // Deliberately test the historical updater on an un-enrolled fixture.
      delete mutatedBudget.growthPolicy
      const mutatedEager = requireRecord(mutatedBudget.eager, 'mutated bundle budget.eager')
      const mutatedRouteBudgets = requireRecord(
        mutatedEager.maxRequestsByRoute,
        'mutated bundle budget.eager.maxRequestsByRoute',
      )

      // Acceptance regression: общий 29 и остальные relations остаются валидны,
      // но одиночное ослабление search 11 → 27 обязано разойтись с точным pin.
      mutatedRouteBudgets['search.html'] = 27
      fs.mkdirSync(jsDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'entry-abcdef.js'), 'x'.repeat(4096))
      fs.writeFileSync(path.join(jsDir, 'index-abcdef.js'), '"quest-country-overview";')
      fs.writeFileSync(
        mutatedBudgetPath,
        JSON.stringify(mutatedBudget, null, 2).replace(/\n/g, '\r\n') + '\r\n',
      )
      fs.writeFileSync(
        updatedContractPath,
        fs.readFileSync(contractTestPath, 'utf8').replace(/\r?\n/g, '\r\n'),
      )
      if (process.platform !== 'win32') {
        fs.chmodSync(mutatedBudgetPath, 0o640)
        fs.chmodSync(updatedContractPath, 0o600)
      }

      expect(() => validateCommittedBudget(mutatedBudgetPath, contractTestPath, false)).toThrow(
        'bundle budget eager request limits must match the committed test pin exactly.',
      )

      const updateResult = runNodeCli([guardScriptPath, '--update'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: mutatedBudgetPath,
        BUNDLE_BUDGET_CONTRACT_TEST: updatedContractPath,
      })
      expect(updateResult).toMatchObject({ status: 0, stderr: '' })

      const updatedBudget = requireRecord(
        JSON.parse(fs.readFileSync(mutatedBudgetPath, 'utf8')),
        'updated bundle budget',
      )
      const updatedEager = validateEagerRequestBudget(updatedBudget.eager, 'updated bundle budget.eager')
      const updatedPin = validateEagerRequestBudget(
        readEagerRequestPin(updatedContractPath),
        'updated eager request pin',
      )
      expect(normalizedRequestBudget(updatedPin)).toEqual(normalizedRequestBudget(updatedEager))
      expect(updatedPin.maxRequestsByRoute['search.html']).toBe(27)
      expect(requireRecord(updatedBudget.total, 'updated bundle budget.total').maxRawKB).toBe(4)
      // #2857: the whole-export row follows the build on --update like TOTAL does.
      const updatedAll = requireRecord(updatedBudget.all, 'updated bundle budget.all')
      expect(updatedAll.maxRawKB).toBeGreaterThanOrEqual(4)
      expect(updatedAll.maxFiles).toBe(Object.keys(updatedBudget.chunks).length)
      expect(() => validateCommittedBudget(mutatedBudgetPath, updatedContractPath, false)).not.toThrow()

      const synchronizedConfig = fs.readFileSync(mutatedBudgetPath, 'utf8')
      const synchronizedContract = fs.readFileSync(updatedContractPath, 'utf8')
      expect(synchronizedConfig.replace(/\r\n/g, '')).not.toContain('\n')
      expect(synchronizedContract.replace(/\r\n/g, '')).not.toContain('\n')
      if (process.platform !== 'win32') {
        expect(fs.statSync(mutatedBudgetPath).mode & 0o777).toBe(0o640)
        expect(fs.statSync(updatedContractPath).mode & 0o777).toBe(0o600)
      }

      const overSpareBudget = JSON.parse(synchronizedConfig)
      const highestRouteLimit = Math.max(
        ...Object.values(overSpareBudget.eager.maxRequestsByRoute).map(Number),
      )
      overSpareBudget.eager.maxRequests = Math.floor(highestRouteLimit * 1.05) + 1
      const overSpareConfig = JSON.stringify(overSpareBudget, null, 2).replace(/\n/g, '\r\n') + '\r\n'
      fs.writeFileSync(mutatedBudgetPath, overSpareConfig)
      const rejectedOverSpareUpdate = runNodeCli([guardScriptPath, '--update'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: mutatedBudgetPath,
        BUNDLE_BUDGET_CONTRACT_TEST: updatedContractPath,
      })
      expect(rejectedOverSpareUpdate.status).toBe(1)
      expect(rejectedOverSpareUpdate.stderr).toContain('fallback spare must stay at or below 5%')
      expect(fs.readFileSync(mutatedBudgetPath, 'utf8')).toBe(overSpareConfig)
      expect(fs.readFileSync(updatedContractPath, 'utf8')).toBe(synchronizedContract)
      fs.writeFileSync(mutatedBudgetPath, synchronizedConfig)

      const renameFailureHook = path.join(tmpDir, 'fail-third-rename.cjs')
      fs.writeFileSync(
        renameFailureHook,
        [
          "const fs = require('fs')",
          'const originalRenameSync = fs.renameSync',
          'let renameCount = 0',
          'fs.renameSync = (...args) => {',
          '  renameCount += 1',
          "  if (renameCount === 3) throw new Error('injected third rename failure')",
          '  return originalRenameSync(...args)',
          '}',
        ].join('\n'),
      )
      const rejectedPartialUpdate = runNodeCli([guardScriptPath, '--update'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: mutatedBudgetPath,
        BUNDLE_BUDGET_CONTRACT_TEST: updatedContractPath,
        NODE_OPTIONS: `--require=${renameFailureHook}`,
      })
      expect(rejectedPartialUpdate.status).toBe(1)
      expect(rejectedPartialUpdate.stderr).toContain('injected third rename failure')
      expect(fs.readFileSync(mutatedBudgetPath, 'utf8')).toBe(synchronizedConfig)
      expect(fs.readFileSync(updatedContractPath, 'utf8')).toBe(synchronizedContract)
      expect(fs.readdirSync(tmpDir).some((name) => /\.(?:tmp|backup)$/.test(name))).toBe(false)

      const contractLineEnding = synchronizedContract.includes('\r\n') ? '\r\n' : '\n'
      const malformedContracts = [
        synchronizedContract.replace(
          `${EAGER_REQUEST_PIN_START}${contractLineEnding}// {`,
          `// missing eager request start marker${contractLineEnding}// {`,
        ),
        `${synchronizedContract}${synchronizedContract.endsWith(contractLineEnding) ? '' : contractLineEnding}` +
          `${EAGER_REQUEST_PIN_START}${contractLineEnding}`,
        synchronizedContract.replace('//   "maxRequests": 32,', '//   "maxRequests": nope,'),
      ]
      for (const malformedContract of malformedContracts) {
        fs.writeFileSync(updatedContractPath, malformedContract)
        const rejectedUpdate = runNodeCli([guardScriptPath, '--update'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_CONFIG: mutatedBudgetPath,
          BUNDLE_BUDGET_CONTRACT_TEST: updatedContractPath,
        })
        expect(rejectedUpdate.status).toBe(1)
        expect(fs.readFileSync(mutatedBudgetPath, 'utf8')).toBe(synchronizedConfig)
        expect(fs.readFileSync(updatedContractPath, 'utf8')).toBe(malformedContract)
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('warns when a route exceeds its own eager JS request budget', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-requests-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(path.join(htmlDir, 'search'), { recursive: true })

      const scriptTags = []
      for (let index = 0; index < 3; index += 1) {
        fs.writeFileSync(path.join(jsDir, `chunk${index}-abcdef.js`), 'globalThis.x = 1;')
        scriptTags.push(`<script src="/_expo/static/js/web/chunk${index}-abcdef.js" defer></script>`)
      }
      // Та же страница под двумя именами: ключ маршрута должен схлопнуться в один.
      fs.writeFileSync(path.join(htmlDir, 'search.html'), `<html><body>${scriptTags.join('')}</body></html>`)
      fs.writeFileSync(
        path.join(htmlDir, 'search', 'index.html'),
        `<html><body>${scriptTags.join('')}</body></html>`,
      )
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: [],
            htmlRoutes: true,
            maxRequests: 99,
            maxRequestsByRoute: { 'search.html': 2 },
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_HTML_DIR: htmlDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout)
      expect(parsed.eagerRequests).toBe(3)
      expect(parsed.warnings).toContainEqual(
        expect.objectContaining({ label: 'EAGER (requests, search.html)', actual: 3, limit: 2, unit: 'count' }),
      )
      // Глобальный потолок 99 не тронут — сработал именно помаршрутный.
      expect(parsed.warnings.filter((b: { label: string }) => /EAGER \(requests/.test(b.label))).toHaveLength(1)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('fails closed when a budgeted route disappears from the build', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-route-missing-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(htmlDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'chunk0-abcdef.js'), 'globalThis.x = 1;')
      fs.writeFileSync(
        path.join(htmlDir, 'index.html'),
        '<html><body><script src="/_expo/static/js/web/chunk0-abcdef.js" defer></script></body></html>',
      )
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: [],
            htmlRoutes: true,
            maxRequestsByRoute: { 'search.html': 32 },
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_HTML_DIR: htmlDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).breaches).toContainEqual({
        label: 'EAGER budgeted route missing from build: search.html',
        missing: true,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('applies grouped route pins to server export public paths using the stricter alias limit', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-server-routes-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(htmlDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'chunk0-abcdef.js'), 'globalThis.x = 1;')
      fs.writeFileSync(path.join(htmlDir, 'profile.html'), '<script src="/_expo/static/js/web/chunk0-abcdef.js"></script>')
      const budget = { eager: { htmlRoutes: true, maxRequests: 10, maxRequestsByRoute: {
        '(tabs)/profile.html': 1, 'profile.html': 2,
      } } }
      fs.writeFileSync(testBudgetPath, JSON.stringify(budget))
      const run = () => runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir, BUNDLE_BUDGET_HTML_DIR: htmlDir, BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })
      expect(run().status).toBe(0)
      fs.writeFileSync(path.join(jsDir, 'chunk1-abcdef.js'), 'globalThis.y = 1;')
      fs.appendFileSync(path.join(htmlDir, 'profile.html'), '<script src="/_expo/static/js/web/chunk1-abcdef.js"></script>')
      expect(JSON.parse(run().stdout).warnings).toContainEqual({ label: 'EAGER (requests, profile.html)', actual: 2, limit: 1, unit: 'count' })
      fs.renameSync(path.join(htmlDir, 'profile.html'), path.join(htmlDir, 'other.html'))
      expect(JSON.parse(run().stdout).breaches).toContainEqual({ label: 'EAGER budgeted route missing from build: profile.html', missing: true })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('holds a named HTML route to its own Brotli ceiling below the worst route (#3316)', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-route-brotli-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(path.join(htmlDir, 'travels'), { recursive: true })
      fs.mkdirSync(jsDir, { recursive: true })
      // Incompressible payloads: Brotli size tracks the byte length.
      let state = 0x9e3779b9
      const noise = (length: number) => {
        const payload = Buffer.alloc(length)
        for (let index = 0; index < length; index += 1) {
          state ^= state << 13
          state ^= state >>> 17
          state ^= state << 5
          payload[index] = state & 0xff
        }
        return payload
      }
      fs.writeFileSync(path.join(jsDir, 'home-abcdef.js'), noise(2048))
      fs.writeFileSync(path.join(jsDir, 'heavy-abcdef.js'), noise(16384))
      const script = (name: string) => `<script src="/_expo/static/js/web/${name}-abcdef.js"></script>`
      fs.writeFileSync(path.join(htmlDir, 'index.html'), script('home'))
      fs.writeFileSync(path.join(htmlDir, 'profile.html'), script('home') + script('heavy'))
      fs.writeFileSync(path.join(htmlDir, 'travels', '[param].html'), script('home'))
      const budget = { eager: {
        htmlRoutes: true, tolerancePct: 0, maxBrotliKB: 32,
        maxBrotliKBByRoute: { 'index.html': 3, '(tabs)/travels/[param].html': 3 },
      } }
      fs.writeFileSync(testBudgetPath, JSON.stringify(budget))
      const run = () => runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir, BUNDLE_BUDGET_HTML_DIR: htmlDir, BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })
      expect(run().status).toBe(0)

      // The home page takes the heavy file back: the worst route is unchanged
      // and stays under its ceiling, only the route's own line sees it.
      fs.appendFileSync(path.join(htmlDir, 'index.html'), script('heavy'))
      const regressed = run()
      expect(regressed.status).toBe(0)
      const warnings = JSON.parse(regressed.stdout).warnings
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toEqual(expect.objectContaining({ label: 'EAGER (brotli, index.html)', configured_limit_kib: 3, checked_limit_kib: 3, unit: 'bytes' }))

      fs.rmSync(path.join(htmlDir, 'travels'), { recursive: true })
      expect(JSON.parse(run().stdout).breaches).toContainEqual({
        label: 'EAGER budgeted route missing from build: travels/[param].html', missing: true,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('warns when the configured eager chunks exceed the Brotli budget', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-eager-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      let state = 0x12345678
      const payload = Buffer.alloc(8192)
      for (let index = 0; index < payload.length; index += 1) {
        state ^= state << 13
        state ^= state >>> 17
        state ^= state << 5
        payload[index] = state & 0xff
      }
      fs.writeFileSync(path.join(jsDir, 'entry-abcdef.js'), payload)
      fs.writeFileSync(path.join(jsDir, '__expo-metro-runtime-abcdef.js'), payload)
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          tolerancePct: 5,
          eager: {
            chunks: ['entry', '__expo-metro-runtime'],
            maxBrotliKB: 0.1,
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout)
      expect(parsed.eagerChunks).toEqual(['entry', '__expo-metro-runtime'])
      expect(parsed.warnings).toContainEqual(
        expect.objectContaining({ label: 'EAGER (brotli)', configured_limit_kib: 0.1, unit: 'bytes' }),
      )
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('fails closed when a configured eager chunk is missing', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-eager-missing-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'entry-abcdef.js'), 'globalThis.__entry = true;')
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: ['entry', '__expo-metro-runtime'],
            maxBrotliKB: 800,
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).breaches).toContainEqual({
        label: 'EAGER chunk missing: __expo-metro-runtime',
        missing: true,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('measures the complete script set of the worst generated HTML route', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-html-eager-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(htmlDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'entry-abcdef.js'), 'globalThis.__entry = true;')
      fs.writeFileSync(path.join(jsDir, '__expo-metro-runtime-abcdef.js'), 'globalThis.__runtime = true;')
      fs.writeFileSync(path.join(jsDir, '__shared-0-abcdef.js'), `const payload = "${'x'.repeat(4096)}";`)
      fs.writeFileSync(
        path.join(htmlDir, 'index.html'),
        '<script src="/_expo/static/js/web/entry-abcdef.js"></script>',
      )
      fs.writeFileSync(
        path.join(htmlDir, 'search.html'),
        '<script src="/_expo/static/js/web/entry-abcdef.js"></script>' +
          '<script src="/_expo/static/js/web/__shared-0-abcdef.js"></script>',
      )
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: ['entry', '__expo-metro-runtime'],
            htmlRoutes: true,
            maxRawKB: 1,
            maxBrotliKB: 800,
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_HTML_DIR: htmlDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({
        eagerPage: 'search.html',
        breaches: [],
        warnings: expect.arrayContaining([expect.objectContaining({ label: 'EAGER (raw)' })]),
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('fails closed when a non-worst HTML route references a missing asset', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-html-missing-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(htmlDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'entry-abcdef.js'), `const payload = "${'x'.repeat(4096)}";`)
      fs.writeFileSync(
        path.join(htmlDir, 'index.html'),
        '<script src="/_expo/static/js/web/entry-abcdef.js"></script>',
      )
      fs.writeFileSync(
        path.join(htmlDir, 'search.html'),
        '<script src="/_expo/static/js/web/missing-abcdef.js"></script>',
      )
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: ['entry'],
            htmlRoutes: true,
            maxBrotliKB: 800,
            tolerancePct: 0,
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_HTML_DIR: htmlDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(1)
      expect(JSON.parse(result.stdout).breaches).toContainEqual({
        label: 'EAGER HTML asset missing: missing-abcdef.js (search.html)',
        missing: true,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('fails closed when the removed global __common chunk reappears', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, '__common-abcdef.js'), `const payload = "${'x'.repeat(4096)}";\n`)
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          tolerancePct: 0,
          forbiddenChunks: ['__common'],
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(1)
      expect(result.stderr).toBe('')
      const parsed = JSON.parse(result.stdout)
      expect(parsed.forbiddenChunks).toEqual(['__common'])
      expect(parsed.breaches).toContainEqual({
        label: 'Forbidden chunk present: __common',
        forbidden: true,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('budgets deferred locale chunks separately from the release total', () => {
    const tmpDir = makeTempDir('metravel-bundle-budget-deferred-')
    try {
      const jsDir = path.join(tmpDir, 'js')
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, '__common-abcdef.js'), 'const boot = true;\n')
      fs.writeFileSync(path.join(jsDir, 'locale-be-abcdef.js'), `const locale = "${'x'.repeat(4096)}";\n`)
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          tolerancePct: 0,
          deferredChunks: ['locale-be'],
          total: { maxRawKB: 0.1, maxGzipKB: 0.1 },
          chunks: {
            'locale-be': { maxRawKB: 5, maxGzipKB: 1 },
          },
        }),
      )

      const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

      expect(result.status).toBe(0)
      const parsed = JSON.parse(result.stdout)
      expect(parsed.breaches).toEqual([])
      expect(parsed.warnings ?? []).toEqual([])
      expect(parsed.totalRawKB).toBeLessThan(parsed.allRawKB)
      expect(parsed.deferredRawKB).toBeGreaterThanOrEqual(4)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  // #1393: ни вес, ни число запросов не отвечают на вопрос «ЧТО именно приехало
  // на этот маршрут». Модуль, достижимый из двух и более async-корней, Metro
  // поднимает в shared-чанк без проверки, кому чанк нужен, и оба прежних гейта
  // остаются зелёными. Атрибуция payload'а к маршрутам закрывает этот пробел.
  describe('eager payload route attribution', () => {
    // Хелпер: сборка из одного чанка с маркером и одного без, разложенная по
    // указанным маршрутам.
    const buildFixture = (
      tmpDir: string,
      routesWithPayload: string[],
      routesWithout: string[],
      marker: string,
    ) => {
      const jsDir = path.join(tmpDir, 'js')
      const htmlDir = path.join(tmpDir, 'html')
      fs.mkdirSync(jsDir, { recursive: true })
      fs.mkdirSync(htmlDir, { recursive: true })
      fs.writeFileSync(path.join(jsDir, 'payload-abcdef.js'), `globalThis.d='${marker}';`)
      fs.writeFileSync(path.join(jsDir, 'plain-abcdef.js'), 'globalThis.x = 1;')
      const tag = (name: string) => `<script src="/_expo/static/js/web/${name}-abcdef.js" defer></script>`
      for (const route of routesWithPayload) {
        fs.mkdirSync(path.dirname(path.join(htmlDir, route)), { recursive: true })
        fs.writeFileSync(path.join(htmlDir, route), `<html><body>${tag('plain')}${tag('payload')}</body></html>`)
      }
      for (const route of routesWithout) {
        fs.mkdirSync(path.dirname(path.join(htmlDir, route)), { recursive: true })
        fs.writeFileSync(path.join(htmlDir, route), `<html><body>${tag('plain')}</body></html>`)
      }
      return { jsDir, htmlDir }
    }

    const writeBudget = (tmpDir: string, payloadSpec: Record<string, unknown>) => {
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(
        testBudgetPath,
        JSON.stringify({
          eager: {
            chunks: [],
            htmlRoutes: true,
            payloadRoutes: { geoCountryOutlines: payloadSpec },
            tolerancePct: 0,
          },
        }),
      )
      return testBudgetPath
    }

    it('keeps grouped payload exclusions active on server export public paths', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-server-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(tmpDir, ['quests.html'], ['profile.html'], marker)
        const testBudgetPath = writeBudget(tmpDir, { marker, maxRoutes: 1, mustNotLoad: ['(tabs)/profile.html'] })
        const run = () => runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir, BUNDLE_BUDGET_HTML_DIR: htmlDir, BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })
        expect(run().status).toBe(0)
        fs.copyFileSync(path.join(htmlDir, 'quests.html'), path.join(htmlDir, 'profile.html'))
        const forbidden = run()
        expect(forbidden.status).toBe(1)
        const output = JSON.parse(forbidden.stdout)
        expect(output.warnings).toContainEqual({ label: 'EAGER payload routes (geoCountryOutlines)', actual: 2, limit: 1, unit: 'count' })
        expect(output.breaches).toContainEqual({ label: 'EAGER payload on forbidden route: geoCountryOutlines on profile.html', forbidden: true })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('counts only the routes that actually load the payload', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-count-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(tmpDir, ['quests.html'], ['index.html', 'map.html'], marker)
        const testBudgetPath = writeBudget(tmpDir, { marker, maxRoutes: 1, mustNotLoad: [] })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(0)
        const output = JSON.parse(result.stdout)
        expect(output.eagerPayloadRoutes).toEqual({ geoCountryOutlines: 1 })
        expect(output.warnings ?? []).toEqual([])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('warns when the payload spreads to more routes than pinned', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-spread-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(tmpDir, ['quests.html', 'index.html'], ['map.html'], marker)
        const testBudgetPath = writeBudget(tmpDir, { marker, maxRoutes: 1, mustNotLoad: [] })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(0)
        expect(JSON.parse(result.stdout).warnings).toContainEqual(
          expect.objectContaining({
            label: 'EAGER payload routes (geoCountryOutlines)',
            actual: 2,
            limit: 1,
            unit: 'count',
          }),
        )
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // Односторонний рэтчет по количеству разрешает разгрузить главную и тем же
    // числом нагрузить карту. Поимённый список закрывает уже отвоёванное.
    it('fails closed when the payload returns to a route freed earlier', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-forbidden-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(tmpDir, ['index.html'], ['quests.html'], marker)
        const testBudgetPath = writeBudget(tmpDir, {
          marker,
          maxRoutes: 99,
          mustNotLoad: ['index.html'],
        })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(1)
        expect(JSON.parse(result.stdout).breaches).toContainEqual({
          label: 'EAGER payload on forbidden route: geoCountryOutlines on index.html',
          forbidden: true,
        })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // Пин на переименованную страницу снимался бы молча — тот же класс дыры,
    // что и пропавший маркер.
    it('fails closed when a pinned route disappears from the build', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-pin-gone-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(tmpDir, ['quests.html'], [], marker)
        const testBudgetPath = writeBudget(tmpDir, {
          marker,
          maxRoutes: 99,
          mustNotLoad: ['renamed-away.html'],
        })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(1)
        expect(JSON.parse(result.stdout).breaches).toContainEqual({
          label: 'EAGER payload pinned route missing from build: geoCountryOutlines on renamed-away.html',
          missing: true,
        })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // `search.html` и `search/index.html` — одна страница; без схлопывания она
    // давала бы двойной вклад и рэтчет считал бы несуществующий рост.
    it('collapses the duplicate index.html route key when counting', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-dedup-')
      try {
        const marker = '4155,4241,-5,23,-8,10'
        const { jsDir, htmlDir } = buildFixture(
          tmpDir,
          ['search.html', 'search/index.html'],
          ['map.html'],
          marker,
        )
        const testBudgetPath = writeBudget(tmpDir, { marker, maxRoutes: 1, mustNotLoad: [] })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(0)
        const output = JSON.parse(result.stdout)
        expect(output.eagerPayloadRoutes).toEqual({ geoCountryOutlines: 1 })
        expect(output.warnings ?? []).toEqual([])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // Молчаливый пропуск был бы худшим исходом: гейт выглядит зелёным, но не
    // охраняет ничего. Маркер обязан находиться в сборке.
    it('fails closed when the payload marker is absent from the build', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-missing-')
      try {
        const { jsDir, htmlDir } = buildFixture(tmpDir, [], ['index.html'], 'unused-marker')
        const testBudgetPath = writeBudget(tmpDir, {
          marker: 'marker-that-does-not-exist',
          maxRoutes: 99,
          mustNotLoad: [],
        })

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_HTML_DIR: htmlDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(1)
        expect(JSON.parse(result.stdout).breaches).toContainEqual({
          label: 'EAGER payload marker not found in build: geoCountryOutlines',
          missing: true,
        })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('fails closed when payload attribution is configured but HTML routes are off', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-payload-nohtml-')
      try {
        const jsDir = path.join(tmpDir, 'js')
        fs.mkdirSync(jsDir, { recursive: true })
        fs.writeFileSync(path.join(jsDir, 'payload-abcdef.js'), "globalThis.d='marker';")
        const testBudgetPath = path.join(tmpDir, 'budget.json')
        fs.writeFileSync(
          testBudgetPath,
          JSON.stringify({
            eager: {
              chunks: [],
              htmlRoutes: false,
              payloadRoutes: { geoCountryOutlines: { marker: 'marker', maxRoutes: 99 } },
              tolerancePct: 0,
            },
          }),
        )

        const result = runNodeCli([guardScriptPath, '--fail', '--json'], {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
        })

        expect(result.status).toBe(1)
        expect(JSON.parse(result.stdout).breaches).toContainEqual({
          label: 'EAGER payload attribution unavailable: geoCountryOutlines (htmlRoutes disabled?)',
          missing: true,
        })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })
  })

  // #2085: Metro называет чанк маршрута по имени файла, поэтому главная,
  // /quests, лендинги и пакеты с входом `index.js` собираются в одинаковые
  // `index-<hash>.js`. Общая сумма прятала, какая страница выросла (#2082/#2083);
  // строки `index:<владелец>` опознают файл по маркеру в собранном JS.
  describe('index chunk owners', () => {
    // Потолок единой строки `index` до разделения. Решение владельца в #2083:
    // сумма строк по владельцам выше него не поднимается.
    const PREVIOUS_INDEX_CEILING = { maxRawKB: 192.4, maxGzipKB: 48.9, maxBrotliKB: 42 }
    const HOME_MARKER = 'home.hero.title'
    const QUESTS_MARKER = 'quests.catalog.title'
    const ownerRows = {
      'index:home': { marker: HOME_MARKER, maxRawKB: 2 },
      'index:quests': { marker: QUESTS_MARKER, maxRawKB: 2 },
    }
    const chunkSource = (marker: string, padding: number) => `globalThis.t='${marker}';/*${'x'.repeat(padding)}*/`
    const legacyCompletion = (prefix = '') =>
      `(function(){var s=typeof document!=="undefined"&&document.currentScript;if(s&&s.namespaceURI==="http://www.w3.org/1999/xhtml"&&s.tagName==="SCRIPT"&&typeof s.src==="string"&&s.src){var k=${JSON.stringify(`${prefix}__expo_chunk_completion__`)};(globalThis[k]||(globalThis[k]=new Set())).add(s.src);}})();`

    const writeFixture = (tmpDir: string, chunkFiles: Record<string, string>, budget: JsonRecord) => {
      const jsDir = path.join(tmpDir, 'js')
      fs.mkdirSync(jsDir, { recursive: true })
      for (const [file, source] of Object.entries(chunkFiles)) {
        fs.writeFileSync(path.join(jsDir, file), source)
      }
      const testBudgetPath = path.join(tmpDir, 'budget.json')
      fs.writeFileSync(testBudgetPath, JSON.stringify(budget))
      return { jsDir, testBudgetPath }
    }

    const runGuard = (jsDir: string, testBudgetPath: string, args = ['--fail', '--json']) =>
      runNodeCli([guardScriptPath, ...args], {
        BUNDLE_BUDGET_JS_DIR: jsDir,
        BUNDLE_BUDGET_CONFIG: testBudgetPath,
      })

    it.each([
      ['late-native-aaaa1111.js', 'clearVideoCacheAsync'],
      ['renamed-bbbb2222.js', 'mountVideoView'],
      ['__shared-cafe-cccc3333.js', 'useVideoPlayer'],
      ['unloaded-dddd4444.js', 'manipulateAsync'],
      ['__shared-beef-eeee5555.js', 'ImageManipulatorContext'],
    ])('forbids a native payload in every emitted JS, including deferred/shared: %s', (file, marker) => {
      const tmpDir = makeTempDir('metravel-bundle-budget-forbidden-payload-')
      const { jsDir, testBudgetPath } = writeFixture(tmpDir, {
        'index-11111111.js': chunkSource(HOME_MARKER, 10),
        'index-22222222.js': chunkSource(QUESTS_MARKER, 10),
        [file]: `globalThis.sdk=${JSON.stringify(marker)};`,
      }, { tolerancePct: 0, chunks: ownerRows, forbiddenPayloads: {
        native: { markers: ['clearVideoCacheAsync', 'mountVideoView', 'useVideoPlayer', 'manipulateAsync', 'ImageManipulatorContext'] },
      } })
      const result = runGuard(jsDir, testBudgetPath)
      expect(result.status).toBe(1)
      const report = JSON.parse(result.stdout)
      expect(report.forbiddenPayloads.native).toEqual([file])
      expect(report.breaches).toContainEqual({ label: `Forbidden payload present: native in ${file}`, forbidden: true })
      expect(report.diagnostic_report.breaches).toContainEqual(expect.objectContaining({ actual: 1, limit: 0, unit: 'count' }))
    })

    it('allows zero payload carriers while still requiring every ordinary owner marker', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-no-native-')
      const { jsDir, testBudgetPath } = writeFixture(tmpDir, {
        'index-11111111.js': chunkSource(HOME_MARKER, 10),
        'index-22222222.js': chunkSource(QUESTS_MARKER, 10),
      }, { tolerancePct: 0, chunks: ownerRows, forbiddenPayloads: { native: { markers: ['clearVideoCacheAsync'] } } })
      const green = runGuard(jsDir, testBudgetPath)
      expect(green.status).toBe(0)
      expect(JSON.parse(green.stdout).forbiddenPayloads.native).toEqual([])
      fs.unlinkSync(path.join(jsDir, 'index-22222222.js'))
      const red = runGuard(jsDir, testBudgetPath)
      expect(red.status).toBe(1)
      expect(JSON.parse(red.stdout).breaches).toContainEqual({ label: `Owner marker not found in build: index:quests ("${QUESTS_MARKER}")`, missing: true })
    })

    it.each([[], {}, null, { native: { markers: [] } }, { native: { markers: [' '] } },
      { native: { markers: [7] } }, { native: { markers: ['same', 'same'] } }, { native: ['marker'] }].map((value) => [value]))(
      'rejects malformed forbidden payload declarations: %j', (forbiddenPayloads) => {
        const tmpDir = makeTempDir('metravel-bundle-budget-bad-forbidden-')
        const { jsDir, testBudgetPath } = writeFixture(tmpDir, {
          'index-11111111.js': chunkSource(HOME_MARKER, 10),
          'index-22222222.js': chunkSource(QUESTS_MARKER, 10),
        }, { tolerancePct: 0, chunks: ownerRows, forbiddenPayloads })
        const result = runGuard(jsDir, testBudgetPath)
        expect(result.status).toBe(1)
        expect(result.stderr).toContain('forbiddenPayloads')
      },
    )

    it('excludes validated compact service data only from named rows, retaining exact TOTAL bytes', () => {
      const { prelude, COMPLETION_KEY } = require('../../scripts/lib/webChunkMetadataCodec')
      const table = { v: 'mc1', f: Array.from({ length: 30 }, (_, i) => `/${'p'.repeat(95)}-${i}.js`), c: [Array.from({ length: 30 }, (_, i) => i)], m: [{ 7: 0 }], p: '' }
      const app = `__d(function(){${chunkSource(HOME_MARKER, 1000)}},1,{"0":7});`
      const compact = app.replace('{"0":7}', '{"0":7,"paths":["mc1",0]}') + `globalThis[${JSON.stringify(COMPLETION_KEY)}]();`
      const chunkFiles = { 'index-11111111.js': compact, 'index-22222222.js': chunkSource(QUESTS_MARKER, 10), '__expo-metro-runtime-33333333.js': prelude(table) }
      const tmpDir = makeTempDir('metravel-bundle-budget-compact-')
      const { jsDir, testBudgetPath } = writeFixture(tmpDir, chunkFiles, { tolerancePct: 0, chunks: ownerRows, total: { maxRawKB: 4 } })
      const result = runGuard(jsDir, testBudgetPath)
      expect(result.status).toBe(0)
      const report = JSON.parse(result.stdout)
      expect(report.diagnostic_report.measurements.named['index:home'].raw).toBe(Buffer.byteLength(app))
      expect(report.diagnostic_report.measurements.total.raw).toBe(Object.values(chunkFiles).reduce((sum, source) => sum + Buffer.byteLength(source), 0))
      expect(report.warnings.map((row: { label: string }) => row.label)).toEqual(['TOTAL (raw)'])
      fs.writeFileSync(path.join(jsDir, 'index-11111111.js'), compact.replace('["mc1",0]', '["mc2",0]'))
      const malformed = runGuard(jsDir, testBudgetPath)
      expect(malformed.status).toBe(1)
      expect(malformed.stderr).toContain('descriptor version')
    })

    it.each([
      `var text='keep,"paths":{"7":["/a.js"]}';`,
      `var text=${JSON.stringify(legacyCompletion())};`,
      `__d(function(){${legacyCompletion()}},1,[]);`,
      legacyCompletion().replace('var k=', 'globalThis.app=1;var k='),
    ])('retains app bytes resembling legacy loader data: %s', (appCode) => {
      const source = chunkSource(HOME_MARKER, 10) + appCode
      const tmpDir = makeTempDir('metravel-bundle-budget-legacy-app-bytes-')
      const { jsDir, testBudgetPath } = writeFixture(tmpDir, {
        'index-11111111.js': source,
        'index-22222222.js': chunkSource(QUESTS_MARKER, 10),
      }, { tolerancePct: 0, chunks: ownerRows })
      const result = runGuard(jsDir, testBudgetPath)
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout).diagnostic_report.measurements.named['index:home'].raw).toBe(Buffer.byteLength(source))
    })

    it.each(['', 'qa_'])('excludes only actual legacy params and generated completion, prefix=%s', (prefix) => {
      const app = `${prefix}__d(function(){${chunkSource(HOME_MARKER, 10)}},1,{"0":7});`
      const source = app.replace('{"0":7}', '{"0":7,"paths":{"7":["/a.js"],"9":"/worker.js","11":[]}}') + legacyCompletion(prefix)
      const chunkFiles = { 'index-11111111.js': source, 'index-22222222.js': chunkSource(QUESTS_MARKER, 10) }
      const tmpDir = makeTempDir('metravel-bundle-budget-legacy-real-')
      const { jsDir, testBudgetPath } = writeFixture(tmpDir, chunkFiles, { tolerancePct: 0, chunks: ownerRows })
      const result = runGuard(jsDir, testBudgetPath)
      expect(result.status).toBe(0)
      const report = JSON.parse(result.stdout)
      expect(report.diagnostic_report.measurements.named['index:home'].raw).toBe(Buffer.byteLength(app))
      expect(report.diagnostic_report.measurements.total.raw).toBe(Object.values(chunkFiles).reduce((sum, body) => sum + Buffer.byteLength(body), 0))
    })

    it.each([null, 'bad', { 7: null }, { 7: [null] }, { bad: '/a.js' }].map((value) => [value]))(
      'rejects malformed actual legacy paths instead of excluding bytes: %j', (paths) => {
        const tmpDir = makeTempDir('metravel-bundle-budget-legacy-invalid-')
        const { jsDir, testBudgetPath } = writeFixture(tmpDir, {
          'index-11111111.js': `__d(function(){${chunkSource(HOME_MARKER, 10)}},1,{"paths":${JSON.stringify(paths)}});`,
          'index-22222222.js': chunkSource(QUESTS_MARKER, 10),
        }, { tolerancePct: 0, chunks: ownerRows })
        const result = runGuard(jsDir, testBudgetPath)
        expect(result.status).toBe(1)
        expect(result.stderr).toContain('Invalid legacy chunk paths')
      },
    )

    it('preserves index ceilings except the owner-approved synchronous trips budget', () => {
      const budget = validateCommittedBudget(budgetPath)
      const rows = requireRecord(budget.chunks, 'bundle budget.chunks')
      expect(rows).not.toHaveProperty('index')

      const committedOwners = Object.entries(rows).filter(([key]) => key.startsWith('index:'))
      expect(committedOwners.length).toBeGreaterThanOrEqual(2)
      expect(Object.entries(rows).filter(([, value]) =>
        Object.hasOwn(requireRecord(value, 'bundle budget row'), 'brotliJitterBytes')
      )).toEqual([['index:quests-country', expect.objectContaining({
        maxBrotliKB: 2.5, brotliJitterBytes: 32,
      })]])
      // #2360 (owner, 2026-10-10): only /trips was re-pinned for the
      // synchronous catalog contract #864. Its allowance cannot fund other owners.
      const previousTripsCeiling = { maxRawKB: 0.7, maxGzipKB: 0.5, maxBrotliKB: 0.4 }
      const synchronousTripsCeiling = { maxRawKB: 13.1, maxGzipKB: 4.8, maxBrotliKB: 4 }
      expect(rows).toHaveProperty('index:trips')
      const sums = { maxRawKB: 0, maxGzipKB: 0, maxBrotliKB: 0 }
      for (const [key, value] of committedOwners) {
        const row = requireRecord(value, `bundle budget.chunks.${key}`)
        ensure(typeof row.marker === 'string' && row.marker.trim().length > 0, `${key} must declare a marker.`)
        for (const metric of Object.keys(sums) as (keyof typeof sums)[]) {
          const ceiling = requireBudgetNumber(row[metric], `bundle budget.chunks.${key}.${metric}`)
          if (key === 'index:trips') {
            expect(ceiling).toBeLessThanOrEqual(synchronousTripsCeiling[metric])
          } else {
            sums[metric] += ceiling
          }
        }
      }
      for (const metric of Object.keys(sums) as (keyof typeof sums)[]) {
        expect(Math.round(sums[metric] * 10) / 10).toBeLessThanOrEqual(
          Math.round((PREVIOUS_INDEX_CEILING[metric] - previousTripsCeiling[metric]) * 10) / 10,
        )
      }
    })

    it('warns only about the owner that grew, whatever the file hash', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-index-owner-')
      try {
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 1000),
            'index-5e6f7a8b.js': chunkSource(QUESTS_MARKER, 1000),
          },
          { tolerancePct: 0, chunks: ownerRows },
        )

        const green = runGuard(jsDir, testBudgetPath)
        expect(green.status).toBe(0)
        const greenReport = JSON.parse(green.stdout)
        expect(greenReport.breaches).toEqual([])
        expect(greenReport.warnings ?? []).toEqual([])
        expect(greenReport.ownerChunks['index:home'].files).toEqual(['index-1a2b3c4d.js'])
        expect(greenReport.ownerChunks['index:quests'].files).toEqual(['index-5e6f7a8b.js'])

        const textReport = runGuard(jsDir, testBudgetPath, ['--fail'])
        expect(textReport.status).toBe(0)
        expect(textReport.stdout).toContain('index:home (index-1a2b3c4d.js): ')
        expect(textReport.stdout).toContain('index:quests (index-5e6f7a8b.js): ')

        // Новый хеш и другой порядок файлов — владелец тот же.
        fs.rmSync(path.join(jsDir, 'index-1a2b3c4d.js'))
        fs.writeFileSync(path.join(jsDir, 'index-ffff0000.js'), chunkSource(HOME_MARKER, 3000))

        const over = runGuard(jsDir, testBudgetPath)
        expect(over.status).toBe(0)
        const warningReport = JSON.parse(over.stdout)
        expect(warningReport.ownerChunks['index:home'].files).toEqual(['index-ffff0000.js'])
        expect(warningReport.warnings.map((b: { label: string }) => b.label)).toEqual(['index:home (raw)'])
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // #2654: экран каталога открывают два маршрута, и Metro уносит его в
    // `__shared-N` с номером, который меняется от сборки к сборке.
    it('finds a __shared owner by marker whatever the shared chunk number, ignoring unclaimed shared chunks', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-shared-owner-')
      const SHARED_MARKER = 'quests.catalog.content'
      try {
        const budget = {
          tolerancePct: 0,
          chunks: { ...ownerRows, '__shared:quests-catalog': { marker: SHARED_MARKER, maxRawKB: 2 } },
        }
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 100),
            'index-5e6f7a8b.js': chunkSource(QUESTS_MARKER, 100),
            '__shared-51-0a0b0c0d.js': chunkSource(SHARED_MARKER, 1000),
            '__shared-7-1f2e3d4c.js': 'x'.repeat(4096),
          },
          budget,
        )

        const green = runGuard(jsDir, testBudgetPath)
        expect(green.status).toBe(0)
        const greenReport = JSON.parse(green.stdout)
        expect(greenReport.breaches).toEqual([])
        expect(greenReport.warnings ?? []).toEqual([])
        expect(greenReport.ownerChunks['__shared:quests-catalog'].files).toEqual(['__shared-51-0a0b0c0d.js'])

        // Перенумерованный и подросший чанк — тот же владелец, предупреждение о размере.
        fs.rmSync(path.join(jsDir, '__shared-51-0a0b0c0d.js'))
        fs.writeFileSync(path.join(jsDir, '__shared-12-9f8e7d6c.js'), chunkSource(SHARED_MARKER, 3000))
        const over = runGuard(jsDir, testBudgetPath)
        expect(over.status).toBe(0)
        const warningReport = JSON.parse(over.stdout)
        expect(warningReport.ownerChunks['__shared:quests-catalog'].files).toEqual(['__shared-12-9f8e7d6c.js'])
        expect(warningReport.warnings.map((b: { label: string }) => b.label)).toEqual(['__shared:quests-catalog (raw)'])

        // Маркер в двух общих чанках — неоднозначность, а не сумма.
        fs.writeFileSync(path.join(jsDir, '__shared-13-5a5b5c5d.js'), chunkSource(SHARED_MARKER, 10))
        const ambiguous = JSON.parse(runGuard(jsDir, testBudgetPath).stdout)
        expect(ambiguous.breaches.map((b: { label: string }) => b.label)).toEqual(
          expect.arrayContaining([expect.stringContaining('Owner marker matches 2 __shared chunks: __shared:quests-catalog')]),
        )
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    // #2741: Expo granular chunks name shared files by owner hash and carry
    // loader metadata (import() file arrays, the completion marker) that the
    // release total counts but a named feature budget does not.
    it('measures named rows without granular loader metadata and finds hash-named shared owners', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-granular-')
      const SHARED_MARKER = 'quests.catalog.content'
      const files = Array.from({ length: 40 }, (_, index) => `/_expo/static/js/web/__shared-${index}abc-${'0'.repeat(32)}.js`)
      const paths = `{"0":12,"paths":{"7":${JSON.stringify(files)}}}`
      const completion = legacyCompletion()
      try {
        const budget = {
          tolerancePct: 0,
          chunks: { ...ownerRows, '__shared:quests-catalog': { marker: SHARED_MARKER, maxRawKB: 1.1 } },
        }
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 100),
            'index-5e6f7a8b.js': chunkSource(QUESTS_MARKER, 100),
            '__shared-744bf9912ad4c9f4-0a0b0c0d.js': `__d(function(){${chunkSource(SHARED_MARKER, 1000)}},5,${paths});${completion}`,
          },
          budget,
        )
        const report = JSON.parse(runGuard(jsDir, testBudgetPath).stdout)
        expect(report.ownerChunks['__shared:quests-catalog'].files).toEqual(['__shared-744bf9912ad4c9f4-0a0b0c0d.js'])
        expect(report.breaches).toEqual([])
        expect(report.warnings ?? []).toEqual([])
        // The metadata is still part of the release total.
        expect(report.allRawKB * 1024).toBeGreaterThan(1.1 * 1024 + files.join('').length)
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('fails closed on an index chunk that no owner claims', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-index-unattributed-')
      try {
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 100),
            'index-5e6f7a8b.js': chunkSource(QUESTS_MARKER, 100),
            'index-0f0f0f0f.js': 'x'.repeat(2048),
          },
          { tolerancePct: 0, chunks: ownerRows },
        )

        const result = runGuard(jsDir, testBudgetPath)
        expect(result.status).toBe(1)
        expect(JSON.parse(result.stdout).breaches).toEqual([
          {
            label: expect.stringMatching(
              /^Unattributed index chunk: index-0f0f0f0f\.js \(2 KB raw \/ [\d.]+ KB gzip \/ [\d.]+ KB brotli\)$/,
            ),
            attribution: true,
          },
        ])

        const textReport = runGuard(jsDir, testBudgetPath, ['--fail'])
        expect(textReport.status).toBe(1)
        expect(textReport.stdout).toContain('  - Unattributed index chunk: index-0f0f0f0f.js (2 KB raw / ')
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('fails closed when a marker is ambiguous or gone', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-index-ambiguous-')
      try {
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 100),
            'index-2b3c4d5e.js': chunkSource(HOME_MARKER, 100),
            'index-3c4d5e6f.js': `${chunkSource(HOME_MARKER, 10)}${chunkSource('other.owner.marker', 10)}`,
          },
          {
            tolerancePct: 0,
            chunks: { ...ownerRows, 'index:other': { marker: 'other.owner.marker', maxRawKB: 2 } },
          },
        )

        const result = runGuard(jsDir, testBudgetPath)
        expect(result.status).toBe(1)
        const breaches = JSON.parse(result.stdout).breaches
        expect(breaches).toContainEqual({
          label: expect.stringMatching(
            /^Ambiguous index chunk: index-3c4d5e6f\.js matches index:home, index:other \(/,
          ),
          attribution: true,
        })
        expect(breaches).toContainEqual({
          label: expect.stringMatching(/^Owner marker matches 3 index chunks: index:home in index-/),
          attribution: true,
        })
        expect(breaches).toContainEqual({
          label: `Owner marker not found in build: index:quests ("${QUESTS_MARKER}")`,
          missing: true,
        })
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('rejects owner rows without a marker or next to the summed row', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-index-config-')
      try {
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          { 'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 100) },
          { tolerancePct: 0, chunks: { ...ownerRows, index: { maxRawKB: 4 } } },
        )
        const coexisting = runGuard(jsDir, testBudgetPath)
        expect(coexisting.status).toBe(1)
        expect(coexisting.stderr).toContain('chunks.index cannot coexist with its per-owner rows index:*')

        fs.writeFileSync(
          testBudgetPath,
          JSON.stringify({ tolerancePct: 0, chunks: { 'index:home': { maxRawKB: 2 } } }),
        )
        const unmarked = runGuard(jsDir, testBudgetPath)
        expect(unmarked.status).toBe(1)
        expect(unmarked.stderr).toContain('chunks.index:home must declare a non-empty "marker" string')
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })

    it('keeps owner markers on --update and refuses to regenerate over an unattributed chunk', () => {
      const tmpDir = makeTempDir('metravel-bundle-budget-index-update-')
      try {
        const committed = validateCommittedBudget(budgetPath)
        // This synthetic owner-only export has no measured entry/home and is
        // deliberately not a production calibration reference.
        const synthetic = { ...committed }
        delete synthetic.measurementReference
        delete synthetic.growthPolicy
        const { jsDir, testBudgetPath } = writeFixture(
          tmpDir,
          {
            'index-1a2b3c4d.js': chunkSource(HOME_MARKER, 1000),
            'index-5e6f7a8b.js': chunkSource(QUESTS_MARKER, 3000),
          },
          { ...synthetic, chunks: ownerRows },
        )
        const pinnedContractPath = path.join(tmpDir, 'contract.test.ts')
        fs.copyFileSync(contractTestPath, pinnedContractPath)
        const env = {
          BUNDLE_BUDGET_JS_DIR: jsDir,
          BUNDLE_BUDGET_CONFIG: testBudgetPath,
          BUNDLE_BUDGET_CONTRACT_TEST: pinnedContractPath,
        }

        expect(runNodeCli([guardScriptPath, '--update'], env)).toMatchObject({ status: 0, stderr: '' })
        const updated = JSON.parse(fs.readFileSync(testBudgetPath, 'utf8'))
        expect(updated.chunks['index:home']).toMatchObject({ marker: HOME_MARKER, maxRawKB: 1 })
        expect(updated.chunks['index:quests']).toMatchObject({ marker: QUESTS_MARKER, maxRawKB: 3 })
        expect(updated.chunks).not.toHaveProperty('index')
        expect(updated.forbiddenPayloads).toEqual(committed.forbiddenPayloads)

        const updatedSource = fs.readFileSync(testBudgetPath, 'utf8')
        fs.writeFileSync(path.join(jsDir, 'index-0f0f0f0f.js'), 'globalThis.u=1;')
        const refused = runNodeCli([guardScriptPath, '--update'], env)
        expect(refused.status).toBe(1)
        expect(refused.stderr).toContain('Cannot update bundle budget: Unattributed index chunk: index-0f0f0f0f.js')
        expect(fs.readFileSync(testBudgetPath, 'utf8')).toBe(updatedSource)
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    })
  })
})
