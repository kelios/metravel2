/**
 * Web export chunking (#2741, ROUTE-BUNDLE-001): Expo's granular strategy plans
 * one chunk per exact owner set, which gave 570 files and 129 <script> tags on
 * the home page (budget 16). This pass merges the planner's shared groups by the
 * HTML routes they are delivered to, the rule our own strategy patch applied
 * before SDK 58 (#1543, #1721), and leaves everything else to upstream:
 * filenames, the runtime chunk, `entryChunks` metadata, async `paths` arrays.
 *
 * Wired through `config.serializer.unstable_mergeGranularChunkPlan` in
 * metro.config.js; the hook call itself is the only line of the metro-config
 * patch.
 *
 * Merging cannot break the closure: every entry requires ALL chunks holding a
 * module it reaches synchronously (upstream's rule, recomputed after the merge).
 * A module that a merge delivers to a route which never reaches it is defined
 * there but never executed: foreign code the route still downloads and parses.
 * The merge therefore prices every pair in bytes (#3316): it takes the pair
 * that adds the least foreign code per saved request, prioritizing routes
 * still above their request pins. Routes with per-route byte ceilings may
 * receive no foreign factories; other routes retain the shared-byte allowance,
 * a route held by an active variant row among them (#3680).
 * Lazy import() groups sit on no HTML route (#3375): they share that budget
 * per async entry instead of being glued into one file by the empty route key.
 */
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const path = require('path')
const { resolveEagerRoutePolicy } = require('./eagerRouteVariants')
const packingReference = require('./granularPackingReference')
const asyncDescriptorReplay = require('./webChunkMetadataReplay')
const closureTrials = new WeakMap()

// #3316: the ceiling of foreign factory bytes one HTML route may receive from
// merged shared files. Until then groups merged on route-set similarity alone
// (Jaccard >= 0.4, #1721), blind to sizes: on the SSR export of 71ff27fe8 the
// home page received 492 KiB of shared factories it never reaches (of 1306 KiB
// outside the entry file), the article 454 KiB of 1581.
// The value is the knee of a replay of that export's raw plan (68 routes,
// Brotli of the factories each route loads, summed): merging identical route
// sets only is the floor and costs up to 84 requests a page; the similarity
// merge stood 15% above the floor at 19 requests; 128 KiB stands 3% above at
// 24 (11 instead of 14 on the home page); 64 KiB buys one more percent for 33
// requests, 256 KiB gives back 3% to return to 19.
const ROUTE_FOREIGN_BUDGET_BYTES = 128 * 1024
const TINY_SHARED_MAX_BYTES = 2 * 1024
const MAX_EXTRA_FACTORY_BYTES_PER_ENTRY = 4 * 1024
const LAYOUT_FILE = /^_layout(\.[^/]+)?\.[jt]sx?$/
const webFallbackPath = (entryPath) => entryPath.replace(/\.web(\.[jt]sx?)$/, '$1')

function popcount32(value) {
  let v = value - ((value >>> 1) & 0x55555555)
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333)
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

function orBits(left, right) {
  const out = new Uint32Array(left.length)
  for (let i = 0; i < left.length; i += 1) out[i] = left[i] | right[i]
  return out
}

function hasBit(bits, index) {
  return (bits[index >>> 5] & (1 << (index & 31))) !== 0
}

function forEachBit(bits, visit) {
  for (let word = 0; word < bits.length; word += 1) {
    for (let rest = bits[word] >>> 0; rest !== 0; rest &= rest - 1) {
      visit(word * 32 + 31 - Math.clz32(rest & -rest))
    }
  }
}

function sharedBitCount(left, right) {
  let count = 0
  for (let i = 0; i < left.length; i += 1) count += popcount32(left[i] & right[i])
  return count
}

function* ownerIndices(bits) {
  for (let index = 0; bits !== 0n; index += 1, bits >>= 1n) {
    if ((bits & 1n) !== 0n) yield index
  }
}

/**
 * Routes an entry can be the entry point of. expo-router chains entries by
 * directory: a layout is an entry point of every route below it, a route file
 * only of itself; entries outside `app/` (lazy components) belong to no route.
 */
function createRouteCoverage(entryPaths, appDir) {
  const prefix = appDir.endsWith(path.sep) ? appDir : appDir + path.sep
  const inApp = entryPaths.filter((entryPath) => entryPath.startsWith(prefix))
  // Expo keeps the fallback context key beside its .web override. They are
  // two async entries, but the browser can visit only one delivery route, and
  // its HTML lists the files of the .web entry alone. The shadowed fallback is
  // therefore an entry point of no route (#3316: /map, whose fallback is a
  // different implementation, counted as a consumer of everything that
  // fallback reaches); what the facade imports from it arrives through the
  // facade.
  const inAppSet = new Set(inApp)
  const shadowed = new Set(inApp.filter((entryPath) => webFallbackPath(entryPath) !== entryPath).map(webFallbackPath).filter((entryPath) => inAppSet.has(entryPath)))
  const routes = [...new Set(inApp.filter((entryPath) => !LAYOUT_FILE.test(path.basename(entryPath))).map(webFallbackPath))]
  const routeIndex = new Map(routes.map((route, index) => [route, index]))
  const words = Math.max(1, Math.ceil(routes.length / 32))
  const coverage = new Map()
  for (const entryPath of entryPaths) {
    const bits = new Uint32Array(words)
    if (entryPath.startsWith(prefix) && !shadowed.has(entryPath)) {
      const covered = LAYOUT_FILE.test(path.basename(entryPath))
        ? routes.filter((route) => route.startsWith(path.dirname(entryPath) + path.sep))
        : [webFallbackPath(entryPath)]
      for (const route of covered) {
        const index = routeIndex.get(route)
        bits[index >>> 5] |= 1 << (index & 31)
      }
    }
    coverage.set(entryPath, bits)
  }
  return { coverage, words, routes }
}

function routeKey(bits) {
  return Array.from(bits, (word) => (word >>> 0).toString(16)).join('.')
}

function routesAreEmpty(routes) {
  for (let word = 0; word < routes.length; word += 1) if (routes[word] !== 0) return false
  return true
}

function sharedOwnerCount(left, right) {
  let shared = left & right
  let count = 0
  while (shared !== 0n) {
    count += popcount32(Number(shared & 0xffffffffn))
    shared >>= 32n
  }
  return count
}

const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
const byOwners = (a, b) => (a.ownerEntries < b.ownerEntries ? -1 : a.ownerEntries > b.ownerEntries ? 1 : 0)

/**
 * Raw atoms (exact sets of entries reaching a module synchronously) with every
 * module the initial entry reaches folded into the initial entry — the
 * placement of the pre-SDK 58 patch. Upstream's own normalization also moves an
 * atom into an importer that is guaranteed to have loaded before (main => a =>
 * b: shared a/b code goes into a). That saves a request but moved ~45 KB raw of
 * shared code into named route files ([param], TravelDetailsPostLcpRuntime,
 * the quests catalog) whose budgets pin feature code (#2741), and the
 * route-set merge below already folds such groups into few files.
 */
function placeAtoms(rawAtoms, initialOwners, webAliases) {
  const modulesByOwners = new Map()
  for (const atom of rawAtoms) {
    let owners = (atom.ownerEntries & initialOwners) !== 0n ? atom.ownerEntries & initialOwners : atom.ownerEntries
    // An SSR .web route synchronously imports its fallback implementation.
    // Keeping both context keys as owners hoists that implementation out of
    // the route facade into shared code. Prefer the web facade only for atoms
    // reached by BOTH aliases; fallback-only and unrelated owners stay intact.
    for (const { fallback, web } of webAliases) {
      if ((owners & fallback) !== 0n && (owners & web) !== 0n) owners &= ~fallback
    }
    const modules = modulesByOwners.get(owners) ?? []
    modules.push(...atom.modules)
    modulesByOwners.set(owners, modules)
  }
  return [...modulesByOwners]
    .map(([ownerEntries, modules]) => ({ ownerEntries, modules: new Set(modules.sort(byPath)) }))
    .sort(byOwners)
}

/** Bytes a module adds to the file that carries it: its transformed factories. */
function factoryBytes(module) {
  let bytes = 0
  for (const output of module.output ?? []) {
    if (typeof output.data?.code === 'string') bytes += Buffer.byteLength(output.data.code, 'utf8')
  }
  return bytes
}

/**
 * A shared group: atoms shipped as one file. `needed[route]` is the part of
 * `bytes` the route reaches; a route of the group receives the rest as foreign.
 */
function foreignBytes(group, route) {
  return hasBit(group.routes, route) ? group.bytes - group.needed[route] : 0
}

/**
 * METRAVEL_MERGE_IDENTICAL_ROUTE_SETS (#1543): groups on the same non-empty
 * route set always ship together, at no cost to any route. The empty route
 * key is not a set (#3375): every lazy import() outside `app/` would share it
 * and become one file before the byte budget could see the pair. Those groups
 * merge later, under the same foreign-byte ceiling, and only when they share
 * a consumer. Equal owner sets are merged too: upstream names a shared file
 * by its owners and materializes one file per owner set.
 */
function mergeIdenticalGroups(groups, reservedOwners) {
  const parent = groups.map((_, index) => index)
  const ownersByRoot = groups.map((group) => group.ownerEntries)
  const find = (index) => (parent[index] === index ? index : (parent[index] = find(parent[index])))
  const firstByKey = new Map()
  groups.forEach((group, index) => {
    const keys = [`o:${group.ownerEntries.toString(16)}`]
    if (!routesAreEmpty(group.routes)) keys.push(`r:${routeKey(group.routes)}`)
    for (const key of keys) {
      if (!firstByKey.has(key)) {
        firstByKey.set(key, index)
        continue
      }
      const left = find(index)
      const right = find(firstByKey.get(key))
      const owners = ownersByRoot[left] | ownersByRoot[right]
      if (reservedOwners.has(owners)) continue
      parent[left] = right
      ownersByRoot[right] = owners
    }
  })
  const mergedByRoot = new Map()
  groups.forEach((group, index) => {
    const rootIndex = find(index)
    const existing = mergedByRoot.get(rootIndex)
    mergedByRoot.set(rootIndex, existing ? mergeGroups(existing, group) : group)
  })
  // A union above can land two results on one owner set; fold those too.
  const groupByOwners = new Map()
  for (const group of mergedByRoot.values()) {
    const existing = groupByOwners.get(group.ownerEntries)
    groupByOwners.set(group.ownerEntries, existing ? mergeGroups(existing, group) : group)
  }
  return [...groupByOwners.values()]
}

/**
 * Min-heap of merge candidates: cheapest price first, equal prices in pair
 * order (left index, then right), the order a full scan of the pairs gives.
 */
function candidateBefore(a, b) {
  if (a.hardUrgent !== b.hardUrgent) return a.hardUrgent
  if (a.urgent !== b.urgent) return a.urgent
  // Stable references only express a preference among already admissible
  // merges, after the existing hard/ordinary request pressure priorities.
  if ((a.stable === true) !== (b.stable === true)) return a.stable === true
  return a.price !== b.price ? a.price < b.price : a.left !== b.left ? a.left < b.left : a.right < b.right
}

function pushCandidate(heap, candidate) {
  let index = heap.length
  heap.push(candidate)
  while (index > 0) {
    const parent = (index - 1) >> 1
    if (!candidateBefore(candidate, heap[parent])) break
    heap[index] = heap[parent]
    index = parent
  }
  heap[index] = candidate
}

function popCandidate(heap) {
  const top = heap[0]
  const last = heap.pop()
  const size = heap.length
  if (size > 0) {
    let index = 0
    for (;;) {
      let child = index * 2 + 1
      if (child >= size) break
      if (child + 1 < size && candidateBefore(heap[child + 1], heap[child])) child += 1
      if (!candidateBefore(heap[child], last)) break
      heap[index] = heap[child]
      index = child
    }
    heap[index] = last
  }
  return top
}

/**
 * METRAVEL_ROUTE_FOREIGN_BUDGET (#3316, replaces the #1721 similarity floor).
 * Merging two groups saves one request on every route that loads both and
 * hands each of them to the routes that load only the other. Take the pair
 * with the fewest foreign bytes added per saved request, until every remaining
 * pair would push some route over `budgetBytes` of foreign shared code. Groups
 * with no common route are never merged: nothing is saved.
 * Two groups on one route set, equal owner sets among them, merge for free and
 * therefore first, so the result keeps one group per owner set.
 *
 * Each quoted pair is looked at once: a refused pair leaves the heap and comes
 * back only with a new quote, after one of its groups has changed. `stats`
 * counts quotes and candidates taken from the heap.
 */
function mergeGroupsWithinRouteBudget(groups, budgetBytes, stats, isolatedRoutes, requestDeficits, reservedOwners, favorCoverage, hardDeficits = null, stablePreferences = null, mayMerge = null) {
  const live = groups.slice()
  const count = live.length
  const routeSlots = count ? live[0].needed.length : 0
  const foreignByRoute = new Float64Array(routeSlots)
  for (const group of live) forEachBit(group.routes, (route) => { foreignByRoute[route] += foreignBytes(group, route) })
  // A candidate quotes two groups as they were: any later change of either
  // (its revision moves, or it is merged away) makes the candidate stale.
  const revision = new Uint32Array(count)
  const heap = []
  let pressureRevision = 0
  const quotePrice = (left, right, added, saved) => {
    let pressureRelief = 0
    let hardRelief = 0
    if (requestDeficits) {
      forEachBit(live[left].routes, (route) => {
        if (!hasBit(live[right].routes, route)) return
        if (hardDeficits?.[route] > 0) hardRelief += 2 * hardDeficits[route] - 1
        if (requestDeficits[route] > 0) {
          // Removing one request reduces the squared deficit by 2D - 1.
          pressureRelief += 2 * requestDeficits[route] - 1
        }
      })
    }
    // On retry, prefer relieving a deficit with a merge that also saves
    // requests on many other routes before their byte allowances fill up.
    // The final rescue is lexicographic: any hard deficit comes before
    // reserve-only pressure. Price its benefit independently, so savings on
    // already-fitting routes cannot exhaust the remaining foreign allowance.
    const benefit = hardRelief || (favorCoverage && pressureRelief ? saved * pressureRelief : saved + pressureRelief)
    return { price: added / benefit, urgent: pressureRelief > 0, hardUrgent: hardRelief > 0 }
  }
  const quote = (a, b) => {
    const left = Math.min(a, b)
    const right = Math.max(a, b)
    if (reservedOwners.has(live[left].ownerEntries | live[right].ownerEntries)) return
    if (mayMerge && !mayMerge(live[left], live[right])) return
    const anchor = live[left].layoutOwner ? live[left] : live[right]
    const other = anchor === live[left] ? live[right] : live[left]
    // A named layout carries its own required-file closure. Keep that closure
    // within its original HTML routes and never collapse two named layouts.
    if (anchor.layoutOwner && (other.layoutOwner || other.routes.some((word, index) => (word & ~anchor.routes[index]) !== 0))) return
    const saved = sharedBitCount(live[left].routes, live[right].routes)
    if (saved === 0) return
    const merged = mergeGroups(live[left], live[right])
    let added = 0
    forEachBit(merged.routes, (route) => {
      added += foreignBytes(merged, route) - foreignBytes(live[left], route) - foreignBytes(live[right], route)
    })
    // Foreign bytes per saved request.
    const stable = stablePreferences?.get(live[left])
    pushCandidate(heap, {
      ...quotePrice(left, right, added, saved), added, saved, left, right,
      ...(stable && stable === stablePreferences.get(live[right]) ? { stable: true } : {}),
      leftRevision: revision[left], rightRevision: revision[right], pressureRevision,
    })
    if (stats) stats.quotes += 1
  }
  for (let left = 0; left < count; left += 1) {
    for (let right = left + 1; right < count; right += 1) quote(left, right)
  }
  while (heap.length > 0) {
    const candidate = popCandidate(heap)
    const { left, right, leftRevision, rightRevision } = candidate
    if (!live[left] || !live[right] || revision[left] !== leftRevision || revision[right] !== rightRevision) continue
    if (candidate.pressureRevision !== pressureRevision) {
      // Request deficits only shrink, so old pressure prices are optimistic.
      // Refresh the heap head while it ranks ahead of the current quotes.
      const current = quotePrice(left, right, candidate.added, candidate.saved)
      if (current.price !== candidate.price || current.urgent !== candidate.urgent || current.hardUrgent !== candidate.hardUrgent) {
        pushCandidate(heap, { ...candidate, ...current, pressureRevision })
        continue
      }
    }
    if (stats) stats.candidates += 1
    const merged = mergeGroups(live[left], live[right])
    const added = new Map()
    let fits = true
    forEachBit(merged.routes, (route) => {
      const extra = foreignBytes(merged, route) - foreignBytes(live[left], route) - foreignBytes(live[right], route)
      added.set(route, extra)
      if (foreignByRoute[route] + extra > (isolatedRoutes.has(route) ? 0 : budgetBytes)) fits = false
    })
    // Budgets only fill up, so a refused pair stays refused until it changes.
    if (!fits) continue
    for (const [route, extra] of added) foreignByRoute[route] += extra
    if (requestDeficits) {
      let changed = false
      forEachBit(live[left].routes, (route) => {
        if (!hasBit(live[right].routes, route)) return
        if (hardDeficits?.[route] > 0) {
          hardDeficits[route] -= 1
          changed = true
        }
        if (requestDeficits[route] > 0) {
          requestDeficits[route] -= 1
          changed = true
        }
      })
      if (changed) pressureRevision += 1
    }
    const stable = stablePreferences?.get(live[left])
    if (stable && stable === stablePreferences.get(live[right])) stablePreferences.set(merged, stable)
    live[left] = merged
    live[right] = null
    revision[left] += 1
    for (let other = 0; other < count; other += 1) {
      if (live[other] && other !== left) quote(left, other)
    }
  }
  return live.filter(Boolean)
}

function foreignBytesForEntry(group, entry) {
  if ((group.ownerEntries & (1n << BigInt(entry))) === 0n) return 0
  return group.bytes - (group.entryNeeded[entry] ?? 0)
}

/**
 * Lazy `import()` groups have an empty route set, so the HTML-route pass
 * never quotes them (`saved === 0`). Merge only the pairs that share a
 * consumer, and only while every owner of the result stays within
 * `budgetBytes` of factory code it does not reach. A negative budget means
 * identical sets only: this pass does nothing.
 */
function mergeLazyGroupsWithinForeignBudget(groups, budgetBytes, stats, reservedOwners, stablePreferences = null, mayMerge = null) {
  if (!(budgetBytes >= 0)) return groups
  const lazy = []
  const rest = []
  for (const group of groups) (routesAreEmpty(group.routes) ? lazy : rest).push(group)
  if (lazy.length < 2) return groups
  const live = lazy.slice()
  const count = live.length
  const entrySlots = live.reduce((max, group) => Math.max(max, group.entryNeeded?.length ?? 0), 0)
  const foreignByEntry = new Float64Array(entrySlots)
  for (const group of live) {
    for (const entry of ownerIndices(group.ownerEntries)) {
      if (entry < entrySlots) foreignByEntry[entry] += foreignBytesForEntry(group, entry)
    }
  }
  const revision = new Uint32Array(count)
  const heap = []
  const quote = (a, b) => {
    const left = Math.min(a, b)
    const right = Math.max(a, b)
    if (reservedOwners.has(live[left].ownerEntries | live[right].ownerEntries)) return
    if (mayMerge && !mayMerge(live[left], live[right])) return
    const saved = sharedOwnerCount(live[left].ownerEntries, live[right].ownerEntries)
    if (saved === 0) return
    const merged = mergeGroups(live[left], live[right])
    let added = 0
    for (const entry of ownerIndices(merged.ownerEntries)) {
      added += foreignBytesForEntry(merged, entry) - foreignBytesForEntry(live[left], entry) - foreignBytesForEntry(live[right], entry)
    }
    const stable = stablePreferences?.get(live[left])
    pushCandidate(heap, { price: added / saved, left, right, leftRevision: revision[left], rightRevision: revision[right],
      ...(stable && stable === stablePreferences.get(live[right]) ? { stable: true } : {}) })
    if (stats) stats.quotes += 1
  }
  for (let left = 0; left < count; left += 1) {
    for (let right = left + 1; right < count; right += 1) quote(left, right)
  }
  while (heap.length > 0) {
    const { left, right, leftRevision, rightRevision } = popCandidate(heap)
    if (!live[left] || !live[right] || revision[left] !== leftRevision || revision[right] !== rightRevision) continue
    if (stats) stats.candidates += 1
    const merged = mergeGroups(live[left], live[right])
    const added = new Map()
    let fits = true
    for (const entry of ownerIndices(merged.ownerEntries)) {
      const extra = foreignBytesForEntry(merged, entry) - foreignBytesForEntry(live[left], entry) - foreignBytesForEntry(live[right], entry)
      added.set(entry, extra)
      const current = entry < foreignByEntry.length ? foreignByEntry[entry] : 0
      if (current + extra > budgetBytes) fits = false
    }
    if (!fits) continue
    for (const [entry, extra] of added) {
      if (entry < foreignByEntry.length) foreignByEntry[entry] += extra
    }
    const stable = stablePreferences?.get(live[left])
    if (stable && stable === stablePreferences.get(live[right])) stablePreferences.set(merged, stable)
    live[left] = merged
    live[right] = null
    revision[left] += 1
    for (let other = 0; other < count; other += 1) {
      if (live[other] && other !== left) quote(left, other)
    }
  }
  return [...rest, ...live.filter(Boolean)]
}

// #3370: a route may deliver a lazy screen in its own HTML. The route file keeps the
// `import()` (the screen stays out of builds without its flag, #2738, and out of every
// other route's files), but a boundary whose lazy chunk arrives after hydration started
// cannot hydrate: the first update from above makes React drop the server markup for the
// fallback, with the focused field in it. A route listed here REQUIRES the chunks of its
// lazy screen: they stand in its <script> set before the entry file, so Expo's loader
// resolves that import() synchronously (`_result`) and the boundary hydrates in place.
// Owners stay as planned and the screen stays an import() of its own. The route counts as a
// consumer of everything the screen reaches (`eagerRouteCoverage`), so the merge prices the
// screen's shared code for this route too - see the isolation rule in `mergeGranularChunkPlan`.
// Paths are relative to the project root; a pair whose route or screen is not an entry
// point of this build (the feature is compiled out) is skipped.
const ROUTE_EAGER_LAZY_SCREENS = Object.freeze([
  ['app/(tabs)/assistant.tsx', 'components/screens/assistant/AssistantScreen.tsx'],
])

function resolveRouteLazyScreens(root, pairs = ROUTE_EAGER_LAZY_SCREENS) {
  return pairs.map(([route, screen]) => [path.join(root, route), path.join(root, screen)])
}

/** Adds the chunks a lazy screen requires to the route that delivers it; order kept, no duplicates. */
function deliverLazyScreensWithRoutes(requiredChunksByEntryPath, routeLazyScreens) {
  for (const [route, screen] of routeLazyScreens ?? []) {
    const own = requiredChunksByEntryPath.get(route)
    const lazy = requiredChunksByEntryPath.get(screen)
    if (!own || !lazy) continue
    const seen = new Set(own)
    requiredChunksByEntryPath.set(route, [...own, ...lazy.filter((chunk) => !seen.has(chunk))])
  }
  return requiredChunksByEntryPath
}

function eagerRouteCoverage(coverage, lazyScreens) {
  const result = new Map(coverage)
  // Follow the requirements in reverse: a previously attached screen travels
  // with its entry when that entry is delivered by another route.
  for (const [route, screen] of [...lazyScreens].reverse()) {
    if (result.has(route) && result.has(screen)) result.set(screen, orBits(result.get(screen), result.get(route)))
  }
  return result
}

function routesForOwners(owners, coverageByEntry, words) {
  let routes = new Uint32Array(words)
  for (const index of ownerIndices(owners)) routes = orBits(routes, coverageByEntry[index])
  return routes
}

function plannedRequestDeficits(chunks, groups, limits, delivery) {
  if (!limits) return null
  // Metro emits the initial bundle and runtime in every generated page.
  const deficits = Int32Array.from(limits, (limit) => 2 - limit)
  const { dependentEntriesByModule, initialOwners, coverageByEntry, words } = delivery
  for (const chunk of chunks) {
    if ((chunk.ownerEntries & initialOwners) !== 0n) continue
    let consumers = 0n
    for (const module of chunk.modules) consumers |= dependentEntriesByModule.get(module) ?? 0n
    forEachBit(routesForOwners(consumers, coverageByEntry, words), (route) => { deficits[route] += 1 })
  }
  for (const group of groups) forEachBit(group.routes, (route) => { deficits[route] += 1 })
  return deficits.map((value) => Math.max(0, value))
}

/** Restrict references to complete current post-identical groups, never layouts,
 * reserved marker chunks, initial/entry facades or partially matching atoms. */
function stablePreferencesForGroups(groups, match, reservedOwners) {
  const eligible = new Map()
  for (const group of groups) {
    if (group.layoutOwner || reservedOwners.has(group.ownerEntries)) continue
    const memberIds = group.atoms.flatMap(atom => [...atom.modules].map(module => match.idFor(module.path)))
    const referenceId = match.byId.get(memberIds[0])
    if (!referenceId || memberIds.some(id => match.byId.get(id) !== referenceId)) continue
    let entry = eligible.get(referenceId)
    if (!entry) eligible.set(referenceId, entry = { groups: [], members: new Set(), owners: 0n })
    entry.groups.push(group)
    for (const id of memberIds) entry.members.add(id)
    entry.owners |= group.ownerEntries
  }
  const labels = new WeakMap()
  const seeds = new Map()
  for (const [id, eligibleGroup] of eligible) {
    const reference = match.groups.get(id)
    if (eligibleGroup.groups.length < 2 || reservedOwners.has(eligibleGroup.owners) ||
        eligibleGroup.members.size !== reference.members.size || [...eligibleGroup.members].some(member => !reference.members.has(member)) ||
        JSON.stringify(match.ownerIds(eligibleGroup.owners)) !== JSON.stringify(reference.placement)) continue
    for (const group of eligibleGroup.groups) labels.set(group, id)
    seeds.set(id, reference)
  }
  if (!seeds.size) return null
  const score = packed => {
    let kept = 0
    const requiredBy = new Map(packed.chunks.map(chunk => [chunk, []]))
    for (const [file, chunks] of packed.requiredChunksByEntryPath) {
      const id = match.idFor(file)
      for (const chunk of chunks) requiredBy.get(chunk).push(id)
    }
    for (const chunk of packed.chunks) {
      const ids = [...chunk.modules].map(module => match.idFor(module.path))
      const reference = seeds.get(match.byId.get(ids[0]))
      if (reference && ids.length === reference.members.size && ids.every(id => reference.members.has(id)) &&
          JSON.stringify(match.ownerIds(chunk.ownerEntries)) === JSON.stringify(reference.placement) &&
          JSON.stringify(requiredBy.get(chunk).sort()) === JSON.stringify(reference.placement)) kept += 1
    }
    return kept
  }
  return { labels, score }
}

// Shared exact planner route inputs; not the distinct refinement/HTML metric.
function plannerRouteInputs(root, entryPaths, applicationDir, lazyScreens) {
  const { coverage, words, routes } = createRouteCoverage(entryPaths, applicationDir)
  const budget = readBundleBudget(root)
  const resolved = resolveEagerRoutes(budget, root, new Set(entryPaths))
  const policy = resolved?.policy
  const bytePinned = bytePinnedRouteKeys(policy)
  const variantHeld = new Set((resolved?.active ?? []).map((variant) => requestRouteKey(variant.route)))
  const pinnedRoutes = routes.flatMap((route, index) => bytePinned.has(sourceRouteKey(route, applicationDir)) ? [index] : [])
  const deliveryCoverage = pinnedRoutes.length ? eagerRouteCoverage(coverage, lazyScreens) : coverage
  return { coverage, words, routes, budget, policy, variantHeld, pinnedRoutes, deliveryCoverage }
}

// Only called from the actual selected serializer capture. This records the
// exact planned-request unit, not estimated final HTML requests.
function selectedPlannerRouteRows(plan, root, dependencyRoot) {
  const entryPaths = plan.entryPoints.map(entry => entry.module.path)
  const applicationDir = path.join(root, 'app')
  const lazyScreens = plan.routeLazyScreens ?? resolveRouteLazyScreens(root)
  const { coverage, words, routes, policy, pinnedRoutes, deliveryCoverage } = plannerRouteInputs(root, entryPaths, applicationDir, lazyScreens)
  const pins = pinnedRoutes.length ? requestLimits(policy, routes, applicationDir) : null
  if (!pins || routes.length > 1024 || entryPaths.length > 1024 || routes.length * (entryPaths.length + lazyScreens.length) > 500000) throw Error('Eager planning provenance unavailable')
  const identity = packingReference.createPathIdentity(root, dependencyRoot)
  const indices = new Set(entryPaths)
  let initialOwners = 0n
  plan.entryPoints.forEach((entry,index) => { if (entry.kind === 'initial') initialOwners |= 1n << BigInt(index) })
  const counts = plannedRequestDeficits(plan.chunks, [], routes.map(() => 0), {
    dependentEntriesByModule: plan.dependentEntriesByModule, initialOwners,
    coverageByEntry: entryPaths.map(entry => deliveryCoverage.get(entry)), words,
  })
  const pairs = values => values.map(pair => pair.map(identity)).sort((a,b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0)
  const aliases = entryPaths.flatMap(entry => {
    const fallback = webFallbackPath(entry)
    return entry.startsWith(applicationDir + path.sep) && fallback !== entry && indices.has(fallback) ? [[fallback,entry]] : []
  })
  return routes.map((route,index) => {
    const source = entryPaths.filter(entry => hasBit(coverage.get(entry),index))
    const delivered = entryPaths.filter(entry => hasBit(deliveryCoverage.get(entry),index))
    const deliveredSet = new Set(delivered)
    return { id:identity(route),key:sourceRouteKey(route,applicationDir),source_entries:source.map(identity).sort(),
      delivery_entries:delivered.map(identity).sort(),layout_entries:source.filter(entry=>LAYOUT_FILE.test(path.basename(entry))).map(identity).sort(),
      shadowed_aliases:pairs(aliases.filter(pair=>pair.some(entry=>deliveredSet.has(entry)))),
      lazy_links:pairs(lazyScreens.filter(pair=>pair.every(entry=>indices.has(entry)) && pair.some(entry=>deliveredSet.has(entry)))),
      planner_requests:counts[index],hard_pin:pins[index] }
  }).sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/**
 * @param plan result of upstream `computeBitSetChunkPlan`
 * @param context granular strategy context ({ options: { projectRoot, serverRoot } })
 * @param options.routeForeignBudgetBytes foreign shared bytes a route may receive; negative: merge identical sets only
 * @param options.stats optional `{ quotes, candidates }` counters of the budget merge, incremented in place
 * @param options.routeLazyScreens `[route, screen]` path pairs relative to the root (default: ROUTE_EAGER_LAZY_SCREENS)
 * @param options.stableReference explicit independently verified graph+roots for tests; canonical stable releases load from accepted numeric lineage
 * @returns the plan with `chunks` and `requiredChunksByEntryPath` replaced
 */
function mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes = ROUTE_FOREIGN_BUDGET_BYTES, appDir, stats, routeLazyScreens, stableReference, historicalCarrierProbe } = {}) {
  const { entryPoints, rawAtoms, dependentEntriesByModule } = plan
  const root = context?.options?.serverRoot ?? context?.options?.projectRoot ?? process.cwd()
  const entryPaths = entryPoints.map((entry) => entry.module.path)
  const entryPathSet = new Set(entryPaths)
  const applicationDir = appDir ?? path.join(root, 'app')
  const lazyScreens = resolveRouteLazyScreens(root, routeLazyScreens)
  const { words, routes, budget, policy, variantHeld, pinnedRoutes, deliveryCoverage } = plannerRouteInputs(root, entryPaths, applicationDir, lazyScreens)
  const sharedChunkMarkers = readSharedChunkMarkers(budget)
  // #3680: a byte-pinned route takes no foreign factories (#3527) - except a route held by an
  // active variant. That route delivers a whole lazy screen, and the screen shares its code with
  // the rest of the site: with the route isolated, none of that shared code may merge with a
  // group the route does not reach, and every route that uses it pays in requests (SSR export
  // of 20dd8ef4b with the assistant: 297 files, profile 30 > 28, quests 21 > 19, roulette
  // 24 > 23, trips/plan/[id] 28 > 24; without the isolation 296 files and every route within
  // its planning target). Such a route is priced as an ordinary one: the shared-byte allowance
  // and the request pressure against its variant pin. Its byte row stays with the guard.
  const isolatedRoutes = new Set(pinnedRoutes.filter((index) => !variantHeld.has(sourceRouteKey(routes[index], applicationDir))))
  const coverageByEntry = entryPaths.map((entry) => deliveryCoverage.get(entry))
  const entryIndex = new Map(entryPaths.map((entryPath, index) => [entryPath, index]))
  const webAliases = entryPaths.flatMap((entryPath, index) => {
    const fallbackIndex = entryIndex.get(webFallbackPath(entryPath))
    return entryPath.startsWith(applicationDir + path.sep) && fallbackIndex != null && fallbackIndex !== index
      ? [{ fallback: 1n << BigInt(fallbackIndex), web: 1n << BigInt(index) }]
      : []
  })

  let initialOwners = 0n
  entryPoints.forEach((entry, index) => {
    if (entry.kind === 'initial') initialOwners |= 1n << BigInt(index)
  })

  const atoms = placeAtoms(rawAtoms, initialOwners, webAliases)
  const chunks = []
  const groups = []
  const layouts = []
  const reservedOwners = new Set()
  for (const atom of atoms) {
    const owners = [...ownerIndices(atom.ownerEntries)]
    // A single owner keeps its modules in its own entry file; initial-owned
    // modules belong to the entry bundle. A named layout can absorb a shared
    // group when both already serve the same routes.
    const ownerPath = entryPaths[owners[0]]
    const layout = pinnedRoutes.length > 0 && owners.length === 1 && ownerPath.startsWith(applicationDir + path.sep) &&
      LAYOUT_FILE.test(path.basename(ownerPath))
    if ((!layout && owners.length < 2) || (atom.ownerEntries & initialOwners) !== 0n) {
      chunks.push(atom)
      continue
    }
    // The owner marker pins this shared payload independently of route byte
    // budgets. Keep its factories and placement key out of later packing.
    if (owners.length > 1 && hasChunkMarker(atom, sharedChunkMarkers)) {
      chunks.push(atom)
      reservedOwners.add(atom.ownerEntries)
      continue
    }
    let routes = routesForOwners(atom.ownerEntries, coverageByEntry, words)
    let bytes = 0
    for (const module of atom.modules) {
      if (entryPathSet.has(module.path)) routes = orBits(routes, deliveryCoverage.get(module.path))
      bytes += factoryBytes(module)
    }
    // Every route of an atom reaches all of it.
    const needed = new Float64Array(words * 32)
    forEachBit(routes, (route) => { needed[route] = bytes })
    // Each owner reaches the whole atom. Foreign code for that entry is the
    // rest of a merged file (#3375, lazy import() outside app/).
    const entryNeeded = new Float64Array(entryPaths.length)
    for (const index of owners) entryNeeded[index] = bytes
    const group = { ownerEntries: atom.ownerEntries, atoms: [atom], routes, bytes, needed, entryNeeded }
    if (layout) layouts.push({ ...group, layoutOwner: atom.ownerEntries })
    else groups.push(group)
  }

  const delivery = { dependentEntriesByModule, initialOwners, coverageByEntry, words }
  // The exported NotFound shell uses both named layout wrappers from the
  // editor HTML. Layouts with the same coverage still keep separate facades.
  const layoutByRoutes = new Map()
  const standaloneLayouts = new Set(layouts)
  for (const layout of layouts) {
    const key = routeKey(layout.routes)
    if (!routesAreEmpty(layout.routes) && !layoutByRoutes.has(key)) layoutByRoutes.set(key, layout)
  }
  const identical = mergeIdenticalGroups(groups, reservedOwners).map((group) => {
    const key = routeKey(group.routes)
    const layout = layoutByRoutes.get(key)
    if (!layout) return group
    layoutByRoutes.delete(key)
    standaloneLayouts.delete(layout)
    return mergeGroups(layout, group)
  })
  for (const layout of standaloneLayouts) chunks.push(layout.atoms[0])
  const pins = pinnedRoutes.length ? requestLimits(policy, routes, applicationDir) : null
  const limits = plannedRequestLimits(policy, pins)
  const pack = (favorCoverage, hardFirst = false, stablePreferences = null, mayMerge = null) => {
    const result = chunks.slice()
    const deficits = plannedRequestDeficits(chunks, identical, limits, delivery)
    const hardDeficits = hardFirst ? plannedRequestDeficits(chunks, identical, pins, delivery) : null
    const budgeted = mergeGroupsWithinRouteBudget(identical, routeForeignBudgetBytes, stats, isolatedRoutes, deficits, reservedOwners, favorCoverage, hardDeficits, stablePreferences, mayMerge)
    const withLazy = mergeLazyGroupsWithinForeignBudget(budgeted, routeForeignBudgetBytes, stats, reservedOwners, stablePreferences, mayMerge)
    // An anchor is emitted with the layout's unique placement key. Only shared
    // groups need the closing owner-set coalescing.
    const merged = [
      ...mergeIdenticalGroups(withLazy.filter((group) => !group.layoutOwner), reservedOwners),
      ...withLazy.filter((group) => group.layoutOwner),
    ]
    for (const group of merged) {
      const modules = group.atoms.flatMap((atom) => [...atom.modules]).sort(byPath)
      result.push({ ownerEntries: group.layoutOwner ?? group.ownerEntries, modules: new Set(modules) })
    }
    return packTinySharedChunks(result, entryPathSet, delivery, isolatedRoutes, reservedOwners, mayMerge)
  }
  let packedChunks = pack(false)
  // #4258/#5297: bounded retries only above a hard pin. Every attempt uses
  // the existing foreign-byte and reserve limits. Keep the original unless
  // every route fits the actual hard pin; ordinary plans stay unchanged.
  if (pins) {
    const exceedsPin = (packed) => plannedRequestDeficits(packed, [], pins, delivery).some((value) => value > 0)
    if (exceedsPin(packedChunks)) {
      const retry = pack(true)
      if (!exceedsPin(retry)) packedChunks = retry
      else {
        const hardRetry = pack(true, true)
        if (!exceedsPin(hardRetry)) packedChunks = hardRetry
      }
    }
  }
  // One bounded extra plan only after ordinary/rescue selection. The graph
  // is a soft preference, not authority to change request/foreign/payload pins.
  // Real canonical off/on guards still measure the exact selected output.
  if (stableReference === undefined) {
    // The loader is inert outside a canonical run. A committed stable numeric
    // release obtains its packing preference from the same verified lineage;
    // no ambient dry flag or independent packing descriptor is needed.
    stableReference = require('./granularPackingReplayReceipt').loadStablePackingReplay(root)
  }
  if (stableReference && pins && routeForeignBudgetBytes >= 0) {
    try {
      const match = packingReference.matchStablePackingGroups(plan, stableReference.roots, stableReference.graph)
      const preference = match && stablePreferencesForGroups(identical, match, reservedOwners)
      if (preference) {
        const zero = routes.map(() => 0)
        const baselineRequests = plannedRequestDeficits(packedChunks, [], zero, delivery)
        const hardPressure = baselineRequests.some((count, index) => count > pins[index])
        // One additional bounded attempt, prioritizing hard deficits if the
        // ordinary/rescue plans still exceed them. Never spend extra foreign
        // bytes or relax the per-entry/request checks below.
        const candidate = pack(hardPressure, hardPressure, preference.labels)
        const candidateRequests = plannedRequestDeficits(candidate, [], zero, delivery)
        const currentPlan = { ...plan, routeLazyScreens: lazyScreens }
        const baseline = withChunkRequirements(currentPlan, packedChunks)
        const proposed = withChunkRequirements(currentPlan, candidate)
        const sameOrFewerEntryRequests = [...proposed.requiredChunksByEntryPath].every(([entry, chunks]) =>
          chunks.length <= baseline.requiredChunksByEntryPath.get(entry).length)
        if (candidate.length <= packedChunks.length && sameOrFewerEntryRequests &&
            candidateRequests.every((count, index) => count <= baselineRequests[index] && count <= pins[index]) &&
            preference.score(proposed) > preference.score(baseline)) {
          packedChunks = candidate
          console.info(process.env.BUNDLE_PACKING_REPLAY_DRY === '1'
            ? '[granular-chunks] dry stable packing candidate selected'
            : '[granular-chunks] reviewed stable packing preference selected')
        }
      }
    } catch { /* Optional reference cannot replace a valid ordinary plan. */ }
  }
  // Inactive explicit probe seam: produce one alternate using only existing
  // legal optional merges constrained to exact prior carriers. A missing
  // verified prior, crossing raw group or unsatisfied pin never promotes it.
  // The actual production candidate/receipt selection is a separate step.
  let closureTrial = null
  const prior = stableReference?.closurePrior
  const probe = prior ? {priorGraph:prior.graph,roots:stableReference.roots,scopeIds:prior.scopeIds} : historicalCarrierProbe
  if (probe) {
    let formation = { phase: 'identity', reason: 'construction-error' }
    try {
      const { priorGraph, roots, scopeIds, observe } = probe
      const identity = packingReference.createPathIdentity(roots.projectRoot, roots.dependencyRoot)
      const mandatoryLayoutGroups = identical.filter(group => group.layoutOwner).map(group => ({
        placement: [...ownerIndices(group.layoutOwner)].map(index => identity(entryPaths[index])).sort(),
        modules: group.atoms.flatMap(atom => [...atom.modules].map(module => identity(module.path))).sort(),
      }))
      formation = { phase: 'permit', reason: 'reference-unavailable' }
      const permit = require('./granularClosurePreservation').createHistoricalCarrierPermit(priorGraph, identity, scopeIds, mandatoryLayoutGroups)
      if (!permit) throw Error('unverified historical carrier reference')
      formation = { phase: 'pack', reason: 'construction-error' }
      const alternative = pack(false, false, null, permit.mayMerge)
      formation = { phase: 'pins', reason: 'construction-error' }
      const zero = routes.map(() => 0)
      const counts = plannedRequestDeficits(alternative, [], zero, delivery)
      const exceeds = pins && counts.some((count,index) => count > pins[index])
      // Diagnostic only; a constrained candidate above any current hard pin
      // remains unavailable. Log at most eight static normalized route names,
      // never a workspace path, factory body or unverified graph.
      if (exceeds) {
        const rows = []
        let over = 0
        counts.forEach((count,index) => {
          if (count <= pins[index]) return
          over++
          if (rows.length >= 8) return
          const route = sourceRouteKey(routes[index],applicationDir)
          rows.push({ route: /^[A-Za-z0-9_./%()[\]-]{1,120}$/.test(route) && !route.includes('..') && !route.startsWith('/') ? route : 'unavailable',
            index, count, limit:pins[index] })
        })
        formation = { phase:'pins',reason:'estimated-hard-pins', over, rows, groups:alternative.length, ...permit.diagnostics() }
      } else formation = { phase:'requirements',reason:'construction-error', groups:alternative.length, ...permit.diagnostics() }
      const candidate = exceeds ? null
        : withChunkRequirements({ ...plan, routeLazyScreens: lazyScreens }, alternative.sort(byOwners))
      if (prior) closureTrial = {prior,roots,candidate,mandatoryLayoutGroups,formation}
      else observe({ candidate, mandatoryLayoutGroups, diagnostics: permit.diagnostics(), formation })
    } catch (error) {
      // Only a fixed reason code is emitted, never an exception message.
      if (error?.message === 'work-bound') formation = {...formation,reason:'work-bound'}
      if (prior) closureTrial = {prior,roots:stableReference.roots,candidate:null,mandatoryLayoutGroups:[],formation}
      /* No candidate; explicit experiment has to prove ordinary or hold. */
    }
  }
  packedChunks.sort(byOwners)

  const finalPlan=asyncDescriptorReplay.rememberPlan(withChunkRequirements({ ...plan, routeLazyScreens: lazyScreens }, packedChunks), stableReference)
  if (closureTrial) closureTrials.set(finalPlan,closureTrial)
  return finalPlan
}

/** Measure only registered module factories, never scripts or raw source files. */
function sharedFactoryInfo(chunk, dependentEntriesByModule, initialOwners, entryPathSet) {
  if ((chunk.ownerEntries & initialOwners) !== 0n || [...ownerIndices(chunk.ownerEntries)].length < 2) return null
  let bytes = 0
  let consumers = 0n
  for (const module of chunk.modules) {
    if (!path.isAbsolute(module.path) || module.path.includes('\0') || module.isVirtual || entryPathSet.has(module.path)) return null
    const requiredBy = dependentEntriesByModule.get(module)
    if (typeof requiredBy !== 'bigint' || requiredBy === 0n || !module.output?.length) return null
    for (const output of module.output) {
      if (!/^js\/module(?:\/|$)/.test(output.type) || typeof output.data?.code !== 'string') return null
      bytes += Buffer.byteLength(output.data.code, 'utf8')
    }
    consumers |= requiredBy
  }
  return { chunk, bytes, consumers, key: [...chunk.modules].sort(byPath).map((module) => module.path).join('\0'), active: true }
}

/**
 * Tiny shared files can survive route-set merging when lazy entries have different
 * owners. Move their factories only to a file every actual consumer already needs.
 * Other consumers may receive definitions, not execution; bound that extra payload.
 */
function packTinySharedChunks(chunks, entryPathSet, delivery, isolatedRoutes, reservedOwners, mayMerge = null) {
  const { dependentEntriesByModule, initialOwners, coverageByEntry, words } = delivery
  const groups = chunks.flatMap((chunk) => {
    if (reservedOwners.has(chunk.ownerEntries)) return []
    const group = sharedFactoryInfo(chunk, dependentEntriesByModule, initialOwners, entryPathSet)
    if (!group) return []
    const routes = routesForOwners(group.consumers, coverageByEntry, words)
    return [{ ...group, isolatedConsumers: [...isolatedRoutes].filter((route) => hasBit(routes, route)) }]
  })
  const bySizeThenPath = (left, right) => left.bytes - right.bytes || (left.key < right.key ? -1 : left.key > right.key ? 1 : 0)
  const extraBytesByEntry = new Map()
  const removed = new Set()
  for (const source of groups.slice().sort(bySizeThenPath)) {
    if (!source.active || source.bytes > TINY_SHARED_MAX_BYTES) continue
    let best = null
    let bestExtraEntries = null
    for (const target of groups) {
      if (!target.active || target === source || (source.consumers & target.consumers) !== source.consumers) continue
      if (mayMerge && !mayMerge(source.chunk, target.chunk)) continue
      if (source.bytes > 0 && target.isolatedConsumers.some((route) => !source.isolatedConsumers.includes(route))) continue
      const extraEntries = [...ownerIndices(target.consumers & ~source.consumers)]
      if (extraEntries.some((index) => (extraBytesByEntry.get(index) ?? 0) + source.bytes > MAX_EXTRA_FACTORY_BYTES_PER_ENTRY)) continue
      if (!best || extraEntries.length < bestExtraEntries.length ||
          (extraEntries.length === bestExtraEntries.length && bySizeThenPath(target, best) < 0)) {
        best = target
        bestExtraEntries = extraEntries
      }
    }
    if (!best) continue
    best.chunk.modules = new Set([...best.chunk.modules, ...source.chunk.modules].sort(byPath))
    best.bytes += source.bytes
    best.key = [...best.chunk.modules].map((module) => module.path).join('\0')
    // Keep the destination's unique placement/name key. Required files below use
    // actual consumers, not that key, including owners normalized for web aliases.
    for (const index of bestExtraEntries) extraBytesByEntry.set(index, (extraBytesByEntry.get(index) ?? 0) + source.bytes)
    source.active = false
    removed.add(source.chunk)
  }
  return chunks.filter((chunk) => !removed.has(chunk))
}

// The reviewed performance migration certifies the exact source's ordinary
// graph measured before raising guard ceilings. Do not feed the new ceilings
// back into either greedy planning or late serializer refinement: the pins
// are optimization inputs, so that would measure a DIFFERENT graph. Only this
// planner uses the verified old budget; the real budget/report/lineage guards
// still read the new tracked budget directly and verify every hard row.
let verifiedPlannerBudget = null
function readBundleBudget(root) {
  const budgetPath = 'config/bundle-budget.json'
  const migrationPath = 'config/reviewed-performance-budget-migration.json'
  const pinPath = 'config/reviewed-planner-budget-reference.json'
  const file = path.join(root, budgetPath)
  const currentBudget = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
  // Match resolveNumericReplayMode: ordinary dev/native exports and clones
  // need neither archived release evidence nor a clean committed source.
  // Canonical prepublication still independently requires the real run proof.
  if (!/^[a-f0-9]{32}$/.test(process.env.BUNDLE_BUDGET_RUN_ID||'')) return currentBudget()
  const fail = () => { throw new Error('Unverified reviewed planner budget') }
  const stat = filename => {
    try { return fs.lstatSync(filename) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
  }
  const hasGit = Boolean(stat(path.join(root, '.git')))
  const git = args => require('node:child_process').execFileSync('git', args,
    {cwd:root,stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024})
  // Non-Git synthetic/local fixtures and ordinary builds without a receipt
  // retain the established direct/current budget behavior.
  const candidates = [migrationPath,pinPath].map(relative=>({
    relative, file:path.join(root,relative),
    tracked:hasGit ? git(['ls-tree','-z','HEAD','--',relative]) : Buffer.alloc(0),
  })).filter(item=>item.tracked.length || stat(item.file))
  if (!candidates.length) return currentBudget()
  // Only a fully verified growth-only renewal can coexist with a producer
  // pin; ordinary hard migrations remain mutually exclusive.
  if (!hasGit) fail()
  const paired=candidates.length===2
  const {relative:receiptPath,file:receiptFile,tracked:trackedReceipt}=paired?candidates.find(item=>item.relative===pinPath):candidates[0]
  if (!stat(receiptFile)?.isFile() || !/^100644 blob [a-f0-9]{40}\t[^\0]+\0$/.test(trackedReceipt.toString('utf8'))
    || !trackedReceipt.toString('utf8').endsWith(`\t${receiptPath}\0`)) fail()
  const readTracked = (filename, relative, max) => {
    const info = stat(filename)
    if (!info?.isFile() || info.size<=0 || info.size>max || fs.realpathSync(filename)!==path.resolve(filename)) fail()
    const bytes=fs.readFileSync(filename)
    if (bytes.length!==info.size || !bytes.equals(git(['show', `${revision}:${relative}`]))) fail()
    return bytes
  }
  const revision = git(['rev-parse','HEAD']).toString('utf8').trim()
  if (!/^[a-f0-9]{40}$/.test(revision)) fail()
  const receiptBytes=readTracked(receiptFile,receiptPath,16384)
  const currentBytes=readTracked(file,budgetPath,4*1024*1024)
  if(paired&&!/^100644 blob [a-f0-9]{40}\tconfig\/reviewed-performance-budget-migration\.json\0$/.test(candidates.find(item=>item.relative===migrationPath).tracked.toString('utf8'))) fail()
  const activeRenewalBytes=paired?readTracked(path.join(root,migrationPath),migrationPath,16384):null
  if(paired&&JSON.parse(activeRenewalBytes.toString('utf8')).schema!==require('./reviewedPerformanceBudgetMigration').RENEWAL_SCHEMA) fail()
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
  const receiptHash=digest(receiptBytes), currentHash=digest(currentBytes)
  // Full immutable archived measurement/source-binding proof once per
  // process/root/revision. Each subsequent planner/refinement/provenance
  // read still compares on-disk config + receipt with exact tracked bytes.
  const cacheKey=JSON.stringify([fs.realpathSync(root),revision,receiptHash,currentHash,activeRenewalBytes?digest(activeRenewalBytes):null,process.env.BUNDLE_BUDGET_RUN_ID,process.env.EXPO_PUBLIC_AI_ASSISTANT])
  // A cached archive proof never authorizes a dirty/replaced source tree.
  // The committed clean policy/reference gate runs on EVERY canonical read.
  const release=require('./granularNumericReleasePolicy')
  if (!release.readStableNumericPolicy(root)) fail()
  if (verifiedPlannerBudget?.key!==cacheKey) {
    const migration=require('./reviewedPerformanceBudgetMigration')
    let receipt=JSON.parse(receiptBytes.toString('utf8'))
    let source=revision, migrationHash=receiptHash
    if (receiptPath===pinPath) {
      // Only a historically published, fully verified lineage member may
      // retain its already measured producer objective. The current hard
      // budget must still be exactly that accepted migration's new budget.
      const fields=['schema','accepted_source_sha','migration_sha256','planner_budget_sha256','accepted_budget_sha256']
      if (!receipt || typeof receipt!=='object' || Array.isArray(receipt)
        || Object.keys(receipt).sort().join(',')!==fields.sort().join(',')
        || receipt.schema!=='reviewed-producer-planner-budget-reference-v1'
        || !/^[a-f0-9]{40}$/.test(receipt.accepted_source_sha)
        || !['migration_sha256','planner_budget_sha256','accepted_budget_sha256'].every(key=>/^[a-f0-9]{64}$/.test(receipt[key]))
        || receipt.accepted_budget_sha256!==currentHash) fail()
      source=receipt.accepted_source_sha
      migrationHash=receipt.migration_sha256
      const reference=require('./granularPackingReplayReceipt').loadStableNumericReplay(root)
      if (!reference?.acceptedReleaseShas?.includes(source) || (paired&&reference.verifiedGrowthOnlyMigrationSha256!==digest(activeRenewalBytes))) fail()
      const historicalBytes=git(['show',`${source}:${migrationPath}`])
      if (digest(historicalBytes)!==migrationHash) fail()
      const historical=JSON.parse(historicalBytes.toString('utf8'))
      if (receipt.planner_budget_sha256!==historical.old_budget_sha256
        || receipt.accepted_budget_sha256!==historical.new_budget_sha256) fail()
      receipt=historical
    }
    const verified=migration.readReviewedMigration(root,source)
    if (!verified || verified.sha256!==migrationHash || verified.newFingerprint!==currentHash) fail()
    if (!/^[a-f0-9]{40}$/.test(receipt.base_sha)) fail()
    const oldBytes=git(['show',`${receipt.base_sha}:${budgetPath}`])
    if (digest(oldBytes)!==verified.oldFingerprint || (receiptPath===pinPath && digest(oldBytes)!==receipt.old_budget_sha256)) fail()
    verifiedPlannerBudget={key:cacheKey,oldBytes}
  }
  return JSON.parse(verifiedPlannerBudget.oldBytes.toString('utf8'))
}

function readSharedChunkMarkers(budget) {
  return Object.entries(budget?.chunks ?? {}).flatMap(([name, spec]) => {
    const marker = spec?.marker
    return name.startsWith('__shared:') && typeof marker === 'string' && marker.trim() ? [marker] : []
  })
}

function hasChunkMarker(chunk, markers) {
  return markers.length > 0 && [...chunk.modules].some((module) => module.output?.some(({ data }) =>
    typeof data?.code === 'string' && markers.some((marker) => data.code.includes(marker))))
}

/** The eager policy of THIS plan and the variants it is held by (./eagerRouteVariants.js). */
function resolveEagerRoutes(budget, root, entryPathSet) {
  return budget?.eager &&
    resolveEagerRoutePolicy(budget.eager, (variant) => entryPathSet.has(path.join(root, variant.whenEntry)))
}

function eagerRoutePolicy(budget, root, entryPathSet) {
  return resolveEagerRoutes(budget, root, entryPathSet)?.policy
}

function bytePinnedRouteKeys(policy) {
  return new Set([
    ...Object.keys(policy?.maxBrotliKBByRoute ?? {}),
    ...Object.keys(policy?.maxBrotliBytesByRoute ?? {}),
  ].map(requestRouteKey))
}

// Same route-group/index normalization as the exported-HTML request guard.
function requestRouteKey(route) {
  return route.split('/').filter((part) => !/^\([^/]+\)$/.test(part)).join('/').replace(/\/index\.html$/, '.html')
}

/**
 * #3534: request counts the plan and the refinement aim for - each pin minus
 * `eager.requestPinReserve` (config/bundle-budget.json; 0 when absent). The
 * guard checks the pin itself, and so does the refinement's skip check. The
 * merge is greedy and priced in bytes, so moving ~1 KB of shared code or one
 * style edit shifts a route's count by one or two (#3316); planning onto the
 * pin left no room for that, and every such edit broke a pin on another route.
 */
function requestPinReserve(policy) {
  const reserve = policy?.requestPinReserve ?? 0
  if (!Number.isInteger(reserve) || reserve < 0) throw new Error('eager.requestPinReserve must be a non-negative integer')
  return reserve
}

function plannedRequestLimits(policy, pins) {
  const reserve = requestPinReserve(policy)
  return pins?.map((pin) => Math.max(1, pin - reserve)) ?? null
}

function requestLimits(policy, routes, applicationDir) {
  if (!policy?.htmlRoutes || !Number.isInteger(policy.maxRequests) || policy.maxRequests < 1) return null
  const keys = routes.map((route) => requestRouteKey(path.relative(applicationDir, route).replace(/\.[jt]sx?$/, '.html')))
  const known = new Set(keys)
  const limits = new Map()
  for (const [route, limit] of Object.entries(policy.maxRequestsByRoute ?? {})) {
    const key = requestRouteKey(route)
    // An unrepresented pin cannot safely be priced from this plan.
    if (!known.has(key) || !Number.isInteger(limit) || limit < 1) return null
    limits.set(key, Math.min(limits.get(key) ?? limit, limit))
  }
  return keys.map((key) => Math.min(limits.get(key) ?? policy.maxRequests, policy.maxRequests))
}

/** Delivery and foreign bytes use actual consumers, never a chunk's naming key. */
function deliveryInfo(chunk, state) {
  let consumers = 0n
  let routes = new Uint32Array(state.words)
  let bytes = 0
  const needed = new Float64Array(state.words * 32)
  for (const module of chunk.modules) {
    const moduleBytes = factoryBytes(module)
    const owners = state.dependentEntriesByModule.get(module) ?? 0n
    let moduleRoutes = new Uint32Array(state.words)
    for (const index of ownerIndices(owners)) moduleRoutes = orBits(moduleRoutes, state.coverage.get(state.entryPaths[index]))
    forEachBit(moduleRoutes, (route) => { needed[route] += moduleBytes })
    routes = orBits(routes, moduleRoutes)
    consumers |= owners
    bytes += moduleBytes
  }
  return { chunk, consumers, routes, bytes, needed }
}

function splitBaseline(chunks, state, measured) {
  const requests = Float64Array.from(state.routes, (route) => measured.get(sourceRouteKey(route, state.applicationDir)).requests)
  const foreign = new Float64Array(state.routes.length)
  const infos = chunks.map((chunk) => deliveryInfo(chunk, state))
  for (const info of infos) {
    if ((info.chunk.ownerEntries & state.initialOwners) === 0n && [...ownerIndices(info.chunk.ownerEntries)].length > 1) {
      forEachBit(info.routes, (route) => { foreign[route] += foreignBytes(info, route) })
    }
  }
  return { infos, requests, foreign }
}

function originalAtomsInChunk(chunk, state) {
  const originals = new Set()
  for (const module of chunk.modules) {
    const atom = state.originalByModule.get(module)
    if (!atom || state.dependentEntriesByModule.get(module) !== atom.ownerEntries) return null
    originals.add(atom)
  }
  // A closing split must not subdivide an original Metro atom.
  for (const atom of originals) for (const module of atom.modules) if (!chunk.modules.has(module)) return null
  return [...originals]
}

function splitPart(atoms, state) {
  const modules = atoms.flatMap((atom) => [...atom.modules]).sort(byPath)
  let ownerEntries = 0n
  for (const module of modules) ownerEntries |= state.placementByModule.get(module)
  const chunk = { ownerEntries, modules: new Set(modules) }
  const factory = sharedFactoryInfo(chunk, state.dependentEntriesByModule, state.initialOwners, state.entryPathSet)
  return factory && factory.bytes > TINY_SHARED_MAX_BYTES ? { ...deliveryInfo(chunk, state), key: factory.key } : null
}

function scoreSplit(source, left, right, state, baseline) {
  let relief = 0
  for (let route = 0; route < state.routes.length; route += 1) {
    const added = Number(hasBit(left.routes, route)) + Number(hasBit(right.routes, route)) - Number(hasBit(source.routes, route))
    const saved = foreignBytes(source, route) - foreignBytes(left, route) - foreignBytes(right, route)
    if (added < 0 || added > 1 || baseline.requests[route] + added > state.limits[route] || saved < 0 ||
        baseline.foreign[route] - saved > state.routeForeignBudgetBytes) return null
    relief += saved
  }
  if (relief <= 0) return null
  // Price the extra registration request for ALL codec consumers, including
  // lazy entries with no HTML route. Replacing one file can add at most one.
  const addedRequests = [...ownerIndices(left.consumers & right.consumers)].length
  return { relief, addedRequests, parts: [left.chunk, right.chunk], key: [left.key, right.key].sort().join('\0\0') }
}

function betterSplit(candidate, best) {
  if (!best) return true
  if (candidate.addedRequests === 0 || best.addedRequests === 0) {
    if (candidate.addedRequests !== best.addedRequests) return candidate.addedRequests === 0
  } else {
    const comparison = candidate.relief * best.addedRequests - best.relief * candidate.addedRequests
    if (comparison !== 0) return comparison > 0
  }
  return candidate.relief !== best.relief ? candidate.relief > best.relief : candidate.key < best.key
}

function ownerPartitions(originals, entryCount) {
  const seen = new Set()
  const partitions = []
  for (let index = 0; index < entryCount; index += 1) {
    const owner = 1n << BigInt(index)
    const left = originals.filter((atom) => (atom.ownerEntries & owner) !== 0n)
    const right = originals.filter((atom) => (atom.ownerEntries & owner) === 0n)
    if (!left.length || !right.length) continue
    const signature = [left, right].map((atoms) => atoms.map((atom) => atom.ownerEntries.toString(16)).sort().join('.')).sort().join('/')
    if (seen.has(signature)) continue
    seen.add(signature)
    partitions.push([left, right])
  }
  return partitions
}

/** Enumerate all safe ORIGINAL-atom cuts, without choosing a raw-proxy winner. */
function sharedSplitCandidates(plan, state, measured, sharedChunkMarkers) {
  state.originalByModule = new Map(plan.rawAtoms.flatMap((atom) => [...atom.modules].map((module) => [module, atom])))
  state.placementByModule = new Map(state.atoms.flatMap((atom) => [...atom.modules].map((module) => [module, atom.ownerEntries])))
  const baseline = splitBaseline(plan.chunks, state, measured)
  const chunkKeys = new Set(plan.chunks.map((chunk) => chunk.ownerEntries))
  const seen = new Set()
  const candidates = []
  for (const source of baseline.infos) {
    if (hasChunkMarker(source.chunk, sharedChunkMarkers)) continue
    if (!sharedFactoryInfo(source.chunk, state.dependentEntriesByModule, state.initialOwners, state.entryPathSet)) continue
    const originals = originalAtomsInChunk(source.chunk, state)
    if (!originals || originals.length < 2) continue
    for (const [owned, foreign] of ownerPartitions(originals, state.entryPaths.length)) {
      const left = splitPart(owned, state)
      const right = splitPart(foreign, state)
      if (!left || !right || left.chunk.ownerEntries === right.chunk.ownerEntries) continue
      const keys = [left.chunk.ownerEntries, right.chunk.ownerEntries]
      if (keys.some((key) => key !== source.chunk.ownerEntries && chunkKeys.has(key))) continue
      const candidate = scoreSplit(source, left, right, state, baseline)
      if (!candidate || seen.has(candidate.key)) continue
      seen.add(candidate.key)
      const chunks = [...plan.chunks.filter((chunk) => chunk !== source.chunk), ...candidate.parts].sort(byOwners)
      candidates.push({ ...candidate, plan: withChunkRequirements(plan, chunks) })
    }
  }
  return candidates.sort((left, right) => betterSplit(left, right) ? -1 : betterSplit(right, left) ? 1 : 0)
}

function withChunkRequirements(plan, chunks) {
  // Same rule as upstream's getRequiredChunksByEntryPath: an entry requires
  // every chunk holding a factory it reaches synchronously.
  const required = plan.entryPoints.map(() => [])
  for (const chunk of chunks) {
    let owners = 0n
    for (const module of chunk.modules) owners |= plan.dependentEntriesByModule.get(module) ?? 0n
    for (const index of ownerIndices(owners)) required[index].push(chunk)
  }
  const requiredChunksByEntryPath = deliverLazyScreensWithRoutes(
    new Map(plan.entryPoints.map((entry, index) => [entry.module.path, required[index]])),
    plan.routeLazyScreens,
  )
  return { ...plan, chunks, requiredChunksByEntryPath }
}

function sourceRouteKey(route, applicationDir) {
  return requestRouteKey(path.relative(applicationDir, route).replace(/\.[jt]sx?$/, '.html'))
}

function refinementState(plan, context, policy) {
  const applicationDir = path.join(context.options.serverRoot ?? context.options.projectRoot, 'app')
  const entryPaths = plan.entryPoints.map((entry) => entry.module.path)
  const { coverage, words, routes } = createRouteCoverage(entryPaths, applicationDir)
  let initialOwners = 0n
  plan.entryPoints.forEach((entry, index) => { if (entry.kind === 'initial') initialOwners |= 1n << BigInt(index) })
  const indices = new Map(entryPaths.map((entry, index) => [entry, index]))
  const aliases = entryPaths.flatMap((entry, index) => {
    const fallback = indices.get(webFallbackPath(entry))
    return entry.startsWith(applicationDir + path.sep) && fallback != null && fallback !== index
      ? [{ fallback: 1n << BigInt(fallback), web: 1n << BigInt(index) }] : []
  })
  const pins = requestLimits(policy, routes, applicationDir)
  return {
    applicationDir, entryPaths, coverage, words, routes, initialOwners,
    pins, limits: plannedRequestLimits(policy, pins), entryPathSet: new Set(entryPaths),
    atoms: placeAtoms(plan.rawAtoms, initialOwners, aliases), dependentEntriesByModule: plan.dependentEntriesByModule,
    routeForeignBudgetBytes: ROUTE_FOREIGN_BUDGET_BYTES,
  }
}

function invalidCandidate(message) {
  const error = new Error(message)
  error.code = 'METRAVEL_REFINEMENT_CANDIDATE'
  return error
}

/** Same metadata matcher as Expo's later HTML writer; this is NOT generated HTML evidence. */
function measureEagerAssets(assets, state, compressionCache) {
  const { getGranularAssetsForRoute } = require(path.join(path.dirname(require.resolve('@expo/cli/package.json')), 'build/src/start/server/metro/serializeHtml'))
  const { compressedSizesSync } = require('./compressedSizes')
  const js = assets.filter((asset) => asset.type === 'js')
  const filenames = new Set()
  for (const asset of js) {
    if (typeof asset.filename !== 'string' || !asset.filename || filenames.has(asset.filename) || typeof asset.source !== 'string') {
      throw invalidCandidate('Invalid or duplicate serialized JS filename/source')
    }
    filenames.add(asset.filename)
  }
  const carriers = js.filter((asset) => asset.metadata?.entryChunks !== undefined)
  if (carriers.length !== 1) throw invalidCandidate('Expected exactly one entryChunks mapping')
  const mapping = carriers[0].metadata.entryChunks
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) throw invalidCandidate('Invalid entryChunks mapping')
  const missing = state.entryPaths.filter((entry) => !Object.hasOwn(mapping, entry) || !Array.isArray(mapping[entry]))
  if (missing.length) throw invalidCandidate(`Missing source/layout entryChunks mapping: ${missing.join(', ')}`)
  const byFilename = new Map(js.map((asset) => [asset.filename, asset]))
  // Initial/lazy entries may need no extra files. A priced source/layout root
  // must have its own real async owner, rather than silently falling back to
  // only the non-async initial/runtime files in Expo's matcher.
  const invalidRoots = state.entryPaths.filter((entry) => {
    if (!state.coverage.get(entry).some((word) => word !== 0)) return false
    const roots = mapping[entry]
    if (!roots.length || roots.some((file) => typeof file !== 'string' || !byFilename.has(file))) return true
    return !roots.some((file) => {
      const asset = byFilename.get(file)
      return asset.metadata?.isAsync && (asset.metadata.entryPaths?.includes(entry) || asset.metadata.modulePaths?.includes(entry))
    })
  })
  if (invalidRoots.length) throw invalidCandidate(`Invalid source/layout root mapping: ${invalidRoots.join(', ')}`)
  const keys = js.map((asset) => createHash('sha256').update(asset.source).digest('hex'))
  const pending = new Map()
  js.forEach((asset, index) => { if (!compressionCache.has(keys[index])) pending.set(keys[index], Buffer.from(asset.source)) })
  const compressed = compressedSizesSync([...pending.values()])
  ;[...pending.keys()].forEach((key, index) => compressionCache.set(key, compressed[index].brotli))
  const sizes = new Map(js.map((asset, index) => [asset.filename, compressionCache.get(keys[index])]))
  const result = new Map()
  state.routes.forEach((route, index) => {
    const chain = state.entryPaths.filter((entry) => hasBit(state.coverage.get(entry), index))
    if (!chain.length) throw invalidCandidate(`Missing source route/layout chain: ${route}`)
    const delivered = getGranularAssetsForRoute(js, chain)
    if (!delivered.length) throw invalidCandidate(`Empty script closure for source route: ${route}`)
    const key = sourceRouteKey(route, state.applicationDir)
    const bytes = delivered.reduce((sum, asset) => sum + sizes.get(asset.filename), 0)
    const previous = result.get(key)
    result.set(key, { bytes: Math.max(previous?.bytes ?? 0, bytes), requests: Math.max(previous?.requests ?? 0, delivered.length) })
  })
  return result
}

/** Routes whose measured script set exceeds its request limit; normalized aliases share a limit and their worst closure. */
function requestPinExcess(measured, state, limits = state.limits) {
  return state.routes.flatMap((route, index) => {
    const { requests } = measured.get(sourceRouteKey(route, state.applicationDir))
    return requests > limits[index] ? [`${route} (${requests} > ${limits[index]})`] : []
  })
}

function eagerConstraints(measured, policy, defaultTolerance) {
  const { roundedByteLimit } = require('./bundleBudgetReport')
  const tolerance = 1 + (policy.tolerancePct ?? defaultTolerance ?? 5) / 100
  const pins = (values) => {
    const result = new Map()
    for (const [route, limit] of Object.entries(values ?? {})) {
      const key = requestRouteKey(route)
      result.set(key, Math.min(result.get(key) ?? Infinity, limit))
    }
    return result
  }
  const coarse = pins(policy.maxBrotliKBByRoute)
  const exact = pins(policy.maxBrotliBytesByRoute)
  const constraints = new Map()
  const add = (key, kind, bytes, limit) => {
    if (!Number.isFinite(limit) || limit < 0) throw invalidCandidate(`Invalid eager byte limit: ${key}`)
    constraints.set(`${key}\0${kind}`, { bytes, limit })
  }
  for (const [key, { bytes }] of measured) {
    if (policy.maxBrotliKB != null) add(key, 'global', bytes, roundedByteLimit(Math.round(policy.maxBrotliKB * tolerance * 10) / 10))
    if (coarse.has(key)) add(key, 'routeKiB', bytes, roundedByteLimit(Math.round(coarse.get(key) * tolerance * 10) / 10))
    if (exact.has(key)) add(key, 'routeExact', bytes, exact.get(key))
  }
  for (const key of [...coarse.keys(), ...exact.keys()]) if (!measured.has(key)) throw invalidCandidate(`Missing byte-pinned source route: ${key}`)
  return constraints
}

function improvement(baseline, measured) {
  let eliminated = 0
  let overflow = 0
  for (const [key, before] of baseline) {
    const after = measured.get(key)
    if (!after || after.limit !== before.limit) throw invalidCandidate(`Changed/missing byte constraint: ${key}`)
    if (before.bytes <= before.limit && after.bytes > after.limit) return null
    if (before.bytes > before.limit) {
      if (after.bytes <= after.limit) eliminated += 1
      overflow += Math.max(0, after.bytes - after.limit)
    }
  }
  const previousOverflow = [...baseline.values()].reduce((sum, row) => sum + Math.max(0, row.bytes - row.limit), 0)
  return eliminated > 0 || overflow < previousOverflow ? { eliminated, overflow } : null
}

function betterMeasured(candidate, best) {
  if (!best) return true
  if (candidate.eliminated !== best.eliminated) return candidate.eliminated > best.eliminated
  if (candidate.overflow !== best.overflow) return candidate.overflow < best.overflow
  return betterSplit(candidate, best)
}

function throwIfCancelled(context) {
  const signal = context.signal ?? context.options.signal
  if (signal?.aborted) throw signal.reason ?? Object.assign(new Error('Serialization cancelled'), { name: 'AbortError' })
}

/**
 * Optional late packaging refinement called by the Expo extension. The ordinary
 * greedy+tiny baseline allocates IDs ONCE. Trials use only those IDs and retain
 * its priority vector: ID priorities belong to the baseline, not the winning cut.
 */
async function refineGranularChunkPlan(plan, context, serializePlan) {
  throwIfCancelled(context)
  const recorder = recordedSerialization(context)
  const replaySupported = supportsReplay(context)
  const snapshot = replaySupported ? cloneSerializationInputs(plan, context) : null
  const before = replaySupported ? serializationInputSignature(plan, context) : null
  const descriptorReference = asyncDescriptorReplay.replayForPlan(plan)
  const closureTrial = closureTrials.get(plan)
  closureTrials.delete(plan)
  const baseline = await asyncDescriptorReplay.serializeWithReplay(plan, recorder.context, undefined, descriptorReference, serializePlan)
  throwIfCancelled(context)
  recorder.seal()
  const finish = async (selected, assets, verified = true) => {
    let closureDecision
    const root = context.options.serverRoot ?? context.options.projectRoot
    if (closureTrial) {
      // Only after the ordinary final exact byte refinement. A trial uses
      // the original sealed ID map, no allocator or serializer re-entry.
      if (verified !== true || !selected || !snapshot || !recorder.supported() ||
          serializationInputSignature(plan,recorder.context)!==before) throw Error('Required closure preservation evidence unavailable')
      const {prior,roots,candidate,mandatoryLayoutGroups}=closureTrial
      const eager=require('./granularEagerProvenance')
      const objective=require('./granularClosurePreservation').createClosurePreservationObjective({
        priorGraph:prior.graph,priorRoutes:prior.routes,scopeIds:prior.scopeIds,mandatoryLayoutGroups,
      })
      const ordinaryGraph=packingReference.capturePackingGraph(selected,roots,assets)
      const ordinaryRoutes=eager.recountPlannerRows(ordinaryGraph,selectedPlannerRouteRows(selected,root,roots.dependencyRoot))
      let decision=objective.validateOrdinary(ordinaryGraph,ordinaryRoutes)
      const ordinaryDecision=decision
      let selection='ordinary'
      if (!decision.eligible) {
        if (!candidate) {
          const reason = /^[a-z -]{1,80}$/.test(ordinaryDecision.reason)
            ? ordinaryDecision.reason : 'unverified-candidate'
          const compatibility = require('./granularClosurePreservation').describeProjectedRawCompatibility(prior.graph,ordinaryGraph,prior.scopeIds,prior.routes)
          throw Error('Required closure preservation candidate unavailable: ' +
            JSON.stringify({ formation: closureTrial.formation, ordinaryReason:reason,
              priorGroups:prior.graph.groups.length, ordinaryGroups:ordinaryGraph.groups.length,
              compatibility }))
        }
        throwIfCancelled(context)
        const trial=cloneSerializationInputs(remapCandidate(candidate,snapshot),snapshot.context)
        const trialContext=recorder.replayContext(trial.context)
        const result=await asyncDescriptorReplay.serializeWithReplay(trial.plan,trialContext,frozenPriorities,descriptorReference,serializePlan)
        throwIfCancelled(context)
        // The current exact byte ceilings/pins still apply to this measured
        // alternative. Final actual HTML prior ceilings are checked separately.
        const budget=readBundleBudget(root)
        const policy=eagerRoutePolicy(budget,root,new Set(candidate.entryPoints.map(entry=>entry.module.path)))
        const state=refinementState(candidate,context,policy)
        if (!state.pins) throw Error('Required closure preservation pins unavailable')
        const measured=measureEagerAssets(result.assets,state,new Map())
        if (requestPinExcess(measured,state,state.pins).length ||
            [...eagerConstraints(measured,policy,budget.tolerancePct).values()].some(row=>row.bytes>row.limit)) {
          throw Error('Required closure preservation candidate exceeds current pins')
        }
        const graph=packingReference.capturePackingGraph(candidate,roots,result.assets)
        const routes=eager.recountPlannerRows(graph,selectedPlannerRouteRows(candidate,root,roots.dependencyRoot))
        decision=objective.compare(ordinaryGraph,ordinaryRoutes,graph,routes)
        if (!decision.eligible) {
          // Bounded scalar diagnostics only: never write an unselected graph,
          // module source, paths or unverified receipt to the release archive.
          const diagnostic = value => /^[a-z -]{1,80}$/.test(value.reason)
            ? value.reason : 'unverified-candidate'
          throw Error('Required closure preservation candidate declined: ' +
            `ordinary=${diagnostic(ordinaryDecision)} alternate=${diagnostic(decision)} ` +
            `groups(prior/ordinary/alternate)=${prior.graph.groups.length}/${ordinaryGraph.groups.length}/${graph.groups.length} ` +
            `work=${decision.work} trials=${decision.trials}`)
        }
        selection='alternate'
        selected=candidate
        assets=result.assets
      }
      closureDecision={prior,ordinaryGraph,ordinaryRoutes,mandatoryLayoutGroups,selection}
    }
    packingReference.captureSelectedPacking(selected, context, assets, verified, () => recorder.snapshotIds(),
      ({root,context:captured,graph,graphSha256}) => {
        require('./granularEagerProvenance').captureSelected({
          root,context:captured,graph,graphSha256,
          routes:() => selectedPlannerRouteRows(selected,root,captured.layout.dependency_root),
        })
        if (closureDecision) require('./granularClosureDecisionEvidence').captureDecision({
          root,context:captured,graphSha256,...closureDecision,
        })
      })
    return assets
  }
  const frozenPriorities = { priorities: Array.isArray(baseline.priorities) ? Object.freeze([...baseline.priorities]) : baseline.priorities,
    ...(baseline.stableIds instanceof Map ? { stableIds: new Map(baseline.stableIds) } : {}) }
  if (!replaySupported) return finish(null, baseline.assets, 'replay unsupported')
  if (!recorder.supported()) return finish(null, baseline.assets, 'allocator recording inconsistent')
  if (serializationInputSignature(plan, recorder.context) !== before) return finish(null, baseline.assets, 'serialization inputs changed')
  const root = context.options.serverRoot ?? context.options.projectRoot
  const budget = readBundleBudget(root)
  // #3370: a route that delivers a lazy screen is priced by the rows of the build it is in -
  // the same rule and the same rows as scripts/guard-bundle-budget.js (./eagerRouteVariants.js).
  const planEntries = new Set(plan.entryPoints.map((entry) => entry.module.path))
  const policy = eagerRoutePolicy(budget, root, planEntries)
  const state = refinementState(plan, context, policy)
  if (!state.pins) return finish(plan, baseline.assets)
  const cache = new Map()
  const measuredBaseline = measureEagerAssets(baseline.assets, state, cache)
  if (process.env.GRANULAR_EAGER_BASELINE === '1') {
    const pinned = bytePinnedRouteKeys(policy)
    const rows = [...measuredBaseline].filter(([key]) => pinned.has(key))
      .map(([key, { bytes, requests }]) => `${key} ${bytes} B Brotli, ${requests} requests`)
    console.log(`[granular-chunks] eager baseline before refinement: ${rows.join('; ')}`)
  }
  // The pins describe the production configuration. A build with another feature set (local and
  // e2e exports compile in what .env turns on) may start above a pin: #3440 aborted such an export
  // here, so no e2e build existed on a machine whose .env differs from production. Refinement has
  // nothing to offer a plan that is already over a request pin - it is left as planned, and the
  // verdict stays with scripts/guard-bundle-budget.js, which fails a release build on the same rows.
  const overPinned = requestPinExcess(measuredBaseline, state, state.pins)
  if (overPinned.length) {
    console.warn(`[granular-chunks] eager request pins exceeded by the planned chunks, refinement skipped: ${overPinned.join(', ')}`)
    return finish(plan, baseline.assets)
  }
  // #3534: merge noise may leave a route inside the reserve (above pin - reserve, within the pin).
  // Such a route keeps its count, but a cut may not grow it: the reserve is not spent on refinement.
  state.limits = state.limits.map((limit, index) =>
    Math.max(limit, measuredBaseline.get(sourceRouteKey(state.routes[index], state.applicationDir)).requests))
  const constraints = eagerConstraints(measuredBaseline, policy, budget.tolerancePct)
  if ([...constraints.values()].every((row) => row.bytes <= row.limit)) return finish(plan, baseline.assets)
  let best = null
  // Ceilings a cut would newly exceed (or a request pin it would break): why relieving cuts are refused.
  const newlyExceeded = new Map()
  const violatedCount = [...constraints.values()].filter((row) => row.bytes > row.limit).length
  // Candidates are in descending secondary (raw-relief/request) order. Once
  // every violated constraint is closed, count/overflow have reached their
  // mathematical optimum and no later candidate can beat the secondary key.
  // Otherwise evaluate every eligible cut; there is no top-N/weight heuristic.
  for (const candidate of sharedSplitCandidates(plan, state, measuredBaseline, readSharedChunkMarkers(budget))) {
    throwIfCancelled(context)
    const trial = cloneSerializationInputs(remapCandidate(candidate.plan, snapshot), snapshot.context)
    const trialContext = recorder.replayContext(trial.context)
    let result
    let score
    let rows
    try {
      result = await asyncDescriptorReplay.serializeWithReplay(trial.plan, trialContext, frozenPriorities, descriptorReference, serializePlan)
      throwIfCancelled(context)
      const measured = measureEagerAssets(result.assets, state, cache)
      // A cut may not buy bytes with a request the route's target does not have:
      // the reserve under the pin is for merge noise, not for refinement.
      const excess = requestPinExcess(measured, state)
      if (excess.length) {
        newlyExceeded.set('request pin', (newlyExceeded.get('request pin') ?? 0) + 1)
        throw invalidCandidate(`Eager request cap exceeded: ${excess.join(', ')}`)
      }
      rows = eagerConstraints(measured, policy, budget.tolerancePct)
      score = improvement(constraints, rows)
      for (const [key, before] of constraints) {
        if (before.bytes <= before.limit && rows.get(key).bytes > rows.get(key).limit) newlyExceeded.set(key, (newlyExceeded.get(key) ?? 0) + 1)
      }
    } catch (error) {
      throwIfCancelled(context)
      // Reject only explicitly ineligible trials. Cancellation, codec errors,
      // assertion failures, OOM and every other serializer failure propagate.
      if (error?.code === 'METRAVEL_REFINEMENT_CANDIDATE') continue
      throw error
    }
    if (score && betterMeasured({ ...candidate, ...score }, best)) best = { ...candidate, ...score, assets: result.assets, rows }
    if (score?.eliminated === violatedCount && score.overflow === 0) return finish(candidate.plan, result.assets)
  }
  // #3523: a plan left above an eager byte ceiling used to leave no trace in the export log; the
  // guard then failed with nothing to say whether the refinement ran, what it tried, or why no cut helped.
  const left = [...(best ? best.rows : constraints)].filter(([, row]) => row.bytes > row.limit)
    .map(([key, row]) => `${key.replace('\0', ' ')} ${row.bytes} > ${row.limit} B`)
  const refused = [...newlyExceeded].map(([key, count]) => `${key.replace('\0', ' ')} ×${count}`)
  console.warn(`[granular-chunks] eager byte ceilings still exceeded after one-cut refinement (${best ? 'best cut kept' : 'no cut improved the plan'}): ${left.join(', ')}` +
    (refused.length ? `; cuts refused for newly exceeding: ${refused.join(', ')}` : ''))
  // Return EXACTLY the measured assets; no second ID allocation or emission.
  return best ? finish(best.plan, best.assets) : finish(plan, baseline.assets)
}

function recordedSerialization(context) {
  const originalOptions = context.options
  const originalConfig = context.serializerConfig ?? {}
  const ids = new Map()
  const pathsById = new Map()
  const argumentShapes = new Map()
  const values = new Map()
  const options = { ...originalOptions }
  const config = { ...originalConfig }
  let sealed = false
  let sealedIds
  let sealedValues
  let consistent = true
  options.createModuleId = function (...args) {
    if (sealed) throw new Error('Baseline allocator recorder already sealed')
    const id = Reflect.apply(originalOptions.createModuleId, this === options ? originalOptions : this, args)
    if (ids.has(args[0]) && ids.get(args[0]) !== id) consistent = false
    if (pathsById.has(id) && pathsById.get(id) !== args[0]) consistent = false
    pathsById.set(id, args[0])
    ids.set(args[0], id)
    const shapes = argumentShapes.get(args[0]) ?? new Set()
    shapes.add(JSON.stringify(args.slice(1)))
    argumentShapes.set(args[0], shapes)
    return id
  }
  const record = (target, original, name) => {
    if (typeof original[name] !== 'function') return
    target[name] = function (...args) {
      if (sealed) throw new Error('Baseline callback recorder already sealed')
      const value = Reflect.apply(original[name], this === target ? original : this, args)
      const key = JSON.stringify([name, args])
      if (values.has(key) && JSON.stringify(values.get(key)) !== JSON.stringify(value)) consistent = false
      try { values.set(key, structuredClone(value)) } catch { consistent = false }
      return value
    }
  }
  record(options, originalOptions, 'getRunModuleStatement')
  record(config, originalConfig, 'getModulesRunBeforeMainModule')
  return {
    context: { ...context, options, serializerConfig: config },
    seal() { sealedIds = new Map(ids); sealedValues = new Map(values); sealed = true },
    supported() { return consistent },
    snapshotIds() { return sealed && consistent ? new Map(sealedIds) : null },
    replayContext(trial) {
      const lookup = function (modulePath, ...args) {
        if (!sealedIds.has(modulePath)) throw invalidCandidate(`Unrecorded module ID path: ${modulePath}`)
        if (!argumentShapes.get(modulePath)?.has(JSON.stringify(args))) throw invalidCandidate(`Changed allocator context: ${modulePath}`)
        return sealedIds.get(modulePath)
      }
      const replayOptions = { ...trial.options, createModuleId: lookup }
      const replayConfig = { ...trial.serializerConfig }
      const replay = (target, name) => {
        if (typeof target[name] !== 'function') return
        target[name] = (...args) => {
          const key = JSON.stringify([name, args])
          if (sealedValues.has(key)) return structuredClone(sealedValues.get(key))
          // Newly split shared chunks are async and never run a main module;
          // Metro ignores runBeforeMainModule for them (getAppendScripts).
          if (name === 'getModulesRunBeforeMainModule' && args.length === 1 && /^__shared-[0-9a-f]{16}\.js$/.test(path.basename(args[0]))) return []
          throw invalidCandidate(`Unrecorded serializer callback: ${name}`)
        }
      }
      replay(replayOptions, 'getRunModuleStatement')
      replay(replayConfig, 'getModulesRunBeforeMainModule')
      return { ...trial, options: replayOptions, serializerConfig: replayConfig }
    },
  }
}

function supportsReplay(context) {
  const plugins = context.serializeChunkOptions?.unstable_beforeAssetSerializationPlugins
  if (plugins?.length || context.serializeChunkOptions?.includeSourceMaps || context.options.inlineSourceMap) return false
  const metadata = context.serializerConfig?.unstable_prepareWebChunkMetadata
  if (metadata && metadata !== require('./webChunkMetadataCodec').prepareWebChunkMetadata) return false
  // Only Metro's default pure filter is replayed on the new metadata prelude.
  // Arbitrary custom filters may inspect changing code or close over state.
  const filter = context.options.processModuleFilter
  if (filter) {
    const defaults = require('metro-config/private/defaults/index').default.getDefaultValues(context.options.projectRoot)
    if (Function.prototype.toString.call(filter) !== Function.prototype.toString.call(defaults.serializer.processModuleFilter)) return false
  }
  return true
}

/** Detect baseline hooks mutating any serializable input before the first trial. */
function serializationInputSignature(plan, context) {
  const hash = createHash('sha256')
  const modules = new Map([...context.graph.dependencies.values(), ...context.preModules].map((module) => [module.path, module]))
  for (const module of [...modules.values()].sort(byPath)) {
    hash.update(JSON.stringify([
      module.path, module.output,
      [...module.dependencies].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0),
    ]))
  }
  const atoms = (values) => values.map((atom) => [atom.ownerEntries.toString(), [...atom.modules].sort(byPath).map((module) => module.path)])
  hash.update(JSON.stringify({
    entries: plan.entryPoints.map((entry) => [entry.module.path, entry.kind]),
    raw: atoms(plan.rawAtoms), chunks: atoms(plan.chunks),
    owners: [...plan.dependentEntriesByModule].sort(([left], [right]) => byPath(left, right)).map(([module, owners]) => [module.path, owners.toString()]),
    workers: plan.workerEntries.map((module) => module.path),
    options: Object.fromEntries(Object.entries(context.options).filter(([key, value]) => key !== 'signal' && typeof value !== 'function')),
    transform: context.graph.transformOptions,
  }))
  return hash.digest('hex')
}

/** Preserve module identity across graph, preModules, plan Maps/Sets and workers. */
function cloneSerializationInputs(plan, context) {
  const seen = new Map()
  const CountingSet = require('@expo/metro/metro/lib/CountingSet').default
  const clone = (value) => {
    if (value === null || typeof value !== 'object') return value
    if (seen.has(value)) return seen.get(value)
    if (value === context.signal || value === context.options.signal) return value
    let leaf
    if (Buffer.isBuffer(value)) leaf = Buffer.from(value)
    else if (value instanceof Date) leaf = new Date(value)
    else if (value instanceof RegExp) leaf = new RegExp(value.source, value.flags)
    else if (value instanceof DataView) leaf = new DataView(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength))
    else if (ArrayBuffer.isView(value)) leaf = new value.constructor(value)
    else if (value instanceof ArrayBuffer) leaf = value.slice(0)
    if (leaf) { seen.set(value, leaf); return leaf }
    if (value instanceof CountingSet) {
      const copy = new CountingSet(value)
      seen.set(value, copy)
      return copy
    }
    const copy = value instanceof Map ? new Map() : value instanceof Set ? new Set() : Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value))
    seen.set(value, copy)
    if (value instanceof Map) for (const [key, item] of value) copy.set(clone(key), clone(item))
    else if (value instanceof Set) for (const item of value) copy.add(clone(item))
    else for (const key of Reflect.ownKeys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if ('value' in descriptor) descriptor.value = clone(descriptor.value)
      Object.defineProperty(copy, key, descriptor)
    }
    return copy
  }
  return clone({ plan, context })
}

function remapCandidate(candidate, snapshot) {
  const modules = new Map(snapshot.plan.rawAtoms.flatMap((atom) => [...atom.modules].map((module) => [module.path, module])))
  const chunks = candidate.chunks.map((chunk) => ({
    ownerEntries: chunk.ownerEntries,
    modules: new Set([...chunk.modules].map((module) => {
      const copy = modules.get(module.path)
      if (!copy) throw invalidCandidate(`Candidate introduces a module: ${module.path}`)
      return copy
    })),
  }))
  return withChunkRequirements(snapshot.plan, chunks)
}

function mergeGroups(left, right) {
  const needed = new Float64Array(left.needed.length)
  for (let route = 0; route < needed.length; route += 1) needed[route] = left.needed[route] + right.needed[route]
  const entryLength = Math.max(left.entryNeeded?.length ?? 0, right.entryNeeded?.length ?? 0)
  const entryNeeded = new Float64Array(entryLength)
  for (let entry = 0; entry < entryLength; entry += 1) {
    entryNeeded[entry] = (left.entryNeeded?.[entry] ?? 0) + (right.entryNeeded?.[entry] ?? 0)
  }
  return {
    ownerEntries: left.ownerEntries | right.ownerEntries,
    layoutOwner: left.layoutOwner ?? right.layoutOwner,
    atoms: [...left.atoms, ...right.atoms],
    routes: orBits(left.routes, right.routes),
    bytes: left.bytes + right.bytes,
    needed,
    entryNeeded,
  }
}

mergeGranularChunkPlan.refine = refineGranularChunkPlan

module.exports = {
  mergeGranularChunkPlan, createRouteCoverage, ROUTE_FOREIGN_BUDGET_BYTES, ROUTE_EAGER_LAZY_SCREENS,
  refineGranularChunkPlan, recordedSerialization, cloneSerializationInputs, selectedPlannerRouteRows, readPlannerBundleBudget: readBundleBudget,
}
