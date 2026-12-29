/** @jest-environment node */
const path = require('path')
const vm = require('node:vm')
const fs = require('node:fs')
const { compressedSizesSync } = require('../../scripts/lib/compressedSizes')
const { mergeGranularChunkPlan, createRouteCoverage, ROUTE_FOREIGN_BUDGET_BYTES, ROUTE_EAGER_LAZY_SCREENS } = require('../../scripts/lib/granularChunkMerge')

const ROOT = '/repo'
const APP = path.join(ROOT, 'app')
const at = (rel: string) => path.join(ROOT, rel)
type TestModule = { path: string; output?: { type: string; data?: { code?: string } }[]; isVirtual?: boolean; getSource?: () => Buffer }
const mod = (rel: string): TestModule => ({ path: at(rel) })

type Atom = { ownerEntries: bigint; modules: Set<TestModule> }

function makePlan(entries: [string, 'initial' | 'dynamic'][], atoms: [number[], string[]][]) {
  const entryPoints = entries.map(([rel, kind]) => ({ module: mod(rel), kind }))
  // Upstream `rawAtoms`: modules grouped by the exact entries reaching them.
  const rawAtoms: Atom[] = atoms.map(([owners, modules]) => ({
    ownerEntries: owners.reduce((bits, index) => bits | (1n << BigInt(index)), 0n),
    modules: new Set(modules.map(mod)),
  }))
  const dependentEntriesByModule = new Map()
  for (const atom of rawAtoms) for (const module of atom.modules) dependentEntriesByModule.set(module, atom.ownerEntries)
  return { entryPoints, rawAtoms, dependentEntriesByModule }
}

const context = { options: { projectRoot: ROOT } }
const names = (atom: Atom) => [...atom.modules].map((m) => path.relative(ROOT, m.path))
const chunkOf = (merged: { chunks: Atom[] }, file: string) => merged.chunks.find((atom) => names(atom).includes(file))

const factory = (bytes: number) => `__d(function(){/*${'.'.repeat(bytes - 22)}*/});`
function setFactory(plan: ReturnType<typeof makePlan>, file: string, bytes: number) {
  const module = plan.rawAtoms.flatMap((atom) => [...atom.modules]).find((item) => item.path === at(file))!
  module.output = [{ type: 'js/module', data: { code: factory(bytes) } }]
  return module
}

describe('granularChunkMerge', () => {
  it('delivers a route through its .web entry: the shadowed fallback is an entry point of no route', () => {
    const entries = ['app/_layout.tsx', 'app/_layout.web.tsx', 'app/index.tsx', 'app/index.web.tsx', 'app/map.tsx'].map(at)
    const { coverage, routes } = createRouteCoverage(entries, APP)
    expect(routes).toEqual([at('app/index.tsx'), at('app/map.tsx')])
    // Two routes (index, map): the .web pair is one delivery route, not two.
    expect(coverage.get(at('app/index.web.tsx'))).toEqual(new Uint32Array([1]))
    expect(coverage.get(at('app/map.tsx'))).toEqual(new Uint32Array([2]))
    expect(coverage.get(at('app/_layout.web.tsx'))).toEqual(new Uint32Array([3]))
    // The HTML of a route lists the files of the .web entry only (#3316).
    expect(coverage.get(at('app/index.tsx'))).toEqual(new Uint32Array([0]))
    expect(coverage.get(at('app/_layout.tsx'))).toEqual(new Uint32Array([0]))
  })

  it('keeps an SSR wrapper and its fallback in the web facade with closed requirements for both context keys', () => {
    const plan = makePlan(
      [['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['app/index.web.tsx', 'dynamic'], ['app/map.tsx', 'dynamic']],
      [
        [[0], ['entry.js']],
        [[2], ['app/index.web.tsx']],
        [[1, 2], ['app/index.tsx', 'components/Home.tsx']],
        [[1], ['fallback-only.ts']],
        [[1, 2, 3], ['shared.ts']],
      ],
    )
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: -1 })
    const facade = chunkOf(merged, 'app/index.web.tsx')
    expect(facade.ownerEntries).toBe(0b100n)
    expect(names(facade)).toEqual(['app/index.tsx', 'app/index.web.tsx', 'components/Home.tsx'])
    expect(chunkOf(merged, 'fallback-only.ts').ownerEntries).toBe(0b10n)
    expect(chunkOf(merged, 'shared.ts').ownerEntries).toBe(0b1100n)
    expect(merged.requiredChunksByEntryPath.get(at('app/index.tsx'))).toEqual(expect.arrayContaining([
      facade, chunkOf(merged, 'fallback-only.ts'), chunkOf(merged, 'shared.ts'),
    ]))
    expect(merged.requiredChunksByEntryPath.get(at('app/index.web.tsx'))).toEqual(expect.arrayContaining([
      facade, chunkOf(merged, 'shared.ts'),
    ]))
    expect(merged.requiredChunksByEntryPath.get(at('app/map.tsx'))).toEqual([chunkOf(merged, 'shared.ts')])
    expect(merged.entryPoints).toBe(plan.entryPoints)
    expect(merged.dependentEntriesByModule).toBe(plan.dependentEntriesByModule)
  })

  it('route coverage: layout covers routes below it, route itself, non-app entry nothing', () => {
    const entryPaths = ['app/_layout.tsx', 'app/(tabs)/_layout.tsx', 'app/(tabs)/index.tsx', 'app/(tabs)/map.tsx', 'app/about.tsx', 'components/Editor.tsx'].map(at)
    const { coverage } = createRouteCoverage(entryPaths, APP)
    const count = (rel: string) => [...coverage.get(at(rel))].reduce((n: number, w: number) => n + w.toString(2).split('1').length - 1, 0)
    expect(count('app/_layout.tsx')).toBe(3)
    expect(count('app/(tabs)/_layout.tsx')).toBe(2)
    expect(count('app/about.tsx')).toBe(1)
    expect(count('components/Editor.tsx')).toBe(0)
  })

  it('merges shared groups within the route budget and remaps every requirement', () => {
    const plan = makePlan(
      [
        ['entry.js', 'initial'],
        ['app/(tabs)/index.tsx', 'dynamic'],
        ['app/(tabs)/map.tsx', 'dynamic'],
        ['app/(tabs)/search.tsx', 'dynamic'],
        ['app/about.tsx', 'dynamic'],
      ],
      [
        [[0], ['entry.js']],
        [[1], ['app/(tabs)/index.tsx']],
        [[2], ['app/(tabs)/map.tsx']],
        [[1, 2], ['a.ts']],
        [[1, 2, 3], ['b.ts']],
        [[3, 4], ['c.ts']],
      ],
    )
    for (const file of ['a.ts', 'b.ts', 'c.ts']) setFactory(plan, file, 3000)
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 3500 })
    // a+b saves a request on index and map for 3000 foreign bytes on search: one
    // file. Adding c would hand 6000 bytes to about, over the budget: c stays.
    const shared = merged.chunks.filter((atom: Atom) => names(atom).some((n) => !n.startsWith('app/') && n !== 'entry.js'))
    expect(shared.map(names)).toEqual(expect.arrayContaining([['a.ts', 'b.ts'], ['c.ts']]))
    expect(shared).toHaveLength(2)
    const ab = shared.find((atom: Atom) => names(atom).includes('a.ts'))
    expect(ab.ownerEntries).toBe(0b1110n)
    // An entry requires every file holding a module it reaches: search needs
    // the merged a+b file for b.ts, index needs it for a.ts and b.ts.
    const required = (rel: string) => merged.requiredChunksByEntryPath.get(at(rel))
    expect(required('app/(tabs)/index.tsx')).toEqual(expect.arrayContaining([ab, chunkOf(merged, 'app/(tabs)/index.tsx')]))
    expect(required('app/(tabs)/search.tsx')).toEqual(expect.arrayContaining([ab, chunkOf(merged, 'c.ts')]))
    expect(required('app/about.tsx')).toEqual([chunkOf(merged, 'c.ts')])
    // Single-owner and initial atoms stay in their own entry's file.
    expect(chunkOf(merged, 'entry.js').ownerEntries).toBe(0b1n)
    expect(names(chunkOf(merged, 'app/(tabs)/index.tsx'))).toEqual(['app/(tabs)/index.tsx'])
  })

  it('merges identical route sets, including groups only lazy components share', () => {
    const plan = makePlan(
      [
        ['entry.js', 'initial'],
        ['app/a.tsx', 'dynamic'],
        ['app/b.tsx', 'dynamic'],
        ['components/Editor.tsx', 'dynamic'],
        ['components/Pdf.tsx', 'dynamic'],
        ['components/Chart.tsx', 'dynamic'],
      ],
      [
        [[3, 4], ['lazy1.ts']],
        [[4, 5], ['lazy2.ts']],
        [[1, 3], ['x.ts']],
        [[1, 4], ['y.ts']],
      ],
    )
    const merged = mergeGranularChunkPlan(plan, context)
    const byModule = (file: string) => merged.chunks.find((atom: Atom) => names(atom).includes(file))
    expect(byModule('lazy1.ts')).toBe(byModule('lazy2.ts'))
    expect(byModule('lazy1.ts')).not.toBe(byModule('x.ts'))
    // x and y both reach only route a: identical route sets ship together.
    expect(byModule('x.ts')).toBe(byModule('y.ts'))
  })

  it('does not glue lazy import() groups past a consumer foreign budget', () => {
    const plan = makePlan(
      [
        ['entry.js', 'initial'],
        ['components/Editor.tsx', 'dynamic'],
        ['components/Pdf.tsx', 'dynamic'],
        ['components/Chart.tsx', 'dynamic'],
      ],
      [
        [[1, 2], ['lazy1.ts']],
        [[2, 3], ['lazy2.ts']],
      ],
    )
    setFactory(plan, 'lazy1.ts', 130 * 1024)
    setFactory(plan, 'lazy2.ts', 130 * 1024)
    const merged = mergeGranularChunkPlan(plan, context)
    const byModule = (file: string) => merged.chunks.find((atom: Atom) => names(atom).includes(file))
    expect(byModule('lazy1.ts')).not.toBe(byModule('lazy2.ts'))
  })

  it('never folds the initial entry into a shared group', () => {
    const plan = makePlan(
      [
        ['entry.js', 'initial'],
        ['app/a.tsx', 'dynamic'],
        ['app/b.tsx', 'dynamic'],
      ],
      [
        [[0, 1], ['boot.ts']],
        [[1, 2], ['shared.ts']],
      ],
    )
    const merged = mergeGranularChunkPlan(plan, context)
    // boot.ts is reached by the initial entry, so it stays in the entry bundle.
    expect(chunkOf(merged, 'boot.ts').ownerEntries).toBe(0b1n)
    expect(merged.requiredChunksByEntryPath.get(at('app/a.tsx'))).toContain(chunkOf(merged, 'boot.ts'))
  })

  it('keeps code a lazily loaded entry shares with its only importer shared, not inside the importer', () => {
    // main => a => b (b only imported by a): upstream would move a/b code into a.
    const plan = makePlan(
      [
        ['entry.js', 'initial'],
        ['app/a.tsx', 'dynamic'],
        ['components/B.tsx', 'dynamic'],
      ],
      [
        [[1], ['app/a.tsx']],
        [[2], ['components/B.tsx']],
        [[1, 2], ['ab.ts']],
      ],
    )
    const merged = mergeGranularChunkPlan(plan, context)
    expect(names(chunkOf(merged, 'app/a.tsx'))).toEqual(['app/a.tsx'])
    expect(chunkOf(merged, 'ab.ts').ownerEntries).toBe(0b110n)
  })
})


const KB = 1024
const moduleBytes = (module: TestModule) => (module.output ?? []).reduce((bytes, output) => bytes + Buffer.byteLength(output.data?.code ?? '', 'utf8'), 0)
const isShared = (chunk: Atom) => (chunk.ownerEntries & 1n) === 0n && chunk.ownerEntries.toString(2).replace(/0/g, '').length > 1

/**
 * Foreign shared bytes per HTML route of a merged plan: what the files of the
 * route's entries (layouts above it and the route file) carry beyond the
 * modules those entries reach. Test plans have no .web pairs.
 */
function foreignByRoute(plan: ReturnType<typeof makePlan>, merged: { chunks: Atom[]; requiredChunksByEntryPath: Map<string, Atom[]> }) {
  const entryPaths = plan.entryPoints.map((entry) => entry.module.path)
  const isLayout = (entryPath: string) => path.basename(entryPath).startsWith('_layout.')
  const result = new Map<string, number>()
  entryPaths.forEach((routePath, routeIndex) => {
    if (!routePath.startsWith(APP + path.sep) || isLayout(routePath)) return
    let chain = 1n << BigInt(routeIndex)
    entryPaths.forEach((entryPath, index) => {
      if (isLayout(entryPath) && routePath.startsWith(path.dirname(entryPath) + path.sep)) chain |= 1n << BigInt(index)
    })
    const files = new Set<Atom>()
    entryPaths.forEach((entryPath, index) => {
      if ((chain & (1n << BigInt(index))) !== 0n) for (const chunk of merged.requiredChunksByEntryPath.get(entryPath) ?? []) files.add(chunk)
    })
    let foreign = 0
    for (const chunk of files) {
      if (!isShared(chunk)) continue
      for (const module of chunk.modules) {
        if ((plan.dependentEntriesByModule.get(module) & chain) === 0n) foreign += moduleBytes(module)
      }
    }
    result.set(path.relative(ROOT, routePath), foreign)
  })
  return result
}

// Deterministic generator (LCG): a root layout, eight routes, four lazy
// components and shared groups of 2.1-60 KB with random owners. Factories stay
// above the tiny-packing threshold, so the budget is the only source of foreign code.
function randomPlan(seed: number) {
  let state = seed >>> 0
  const next = (limit: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % limit
  }
  const entries: [string, 'initial' | 'dynamic'][] = [
    ['entry.js', 'initial'],
    ['app/_layout.tsx', 'dynamic'],
    ...Array.from({ length: 8 }, (_, index): [string, 'dynamic'] => [`app/r${index}.tsx`, 'dynamic']),
    ...Array.from({ length: 4 }, (_, index): [string, 'dynamic'] => [`components/L${index}.tsx`, 'dynamic']),
  ]
  const ownerSets = new Map<string, number[]>()
  while (ownerSets.size < 40) {
    const owners = new Set<number>()
    const size = 2 + next(4)
    while (owners.size < size) owners.add(1 + next(entries.length - 1))
    const sorted = [...owners].sort((a, b) => a - b)
    ownerSets.set(sorted.join(','), sorted)
  }
  const atoms = [...ownerSets.values()].map((owners, index): [number[], string[]] => [owners, [`m${index}.ts`]])
  const plan = makePlan(entries, atoms)
  atoms.forEach(([, [file]]) => setFactory(plan, file, 2100 + next(58 * KB)))
  return plan
}

// #3370: роут доставляет чанк своего отложенного экрана в собственном HTML — без статического импорта.
describe('route delivers its lazy screen (#3370)', () => {
  const entries: [string, 'initial' | 'dynamic'][] = [
    ['entry.js', 'initial'],
    ['app/(tabs)/assistant.tsx', 'dynamic'],
    ['app/(tabs)/search.tsx', 'dynamic'],
    ['components/screens/assistant/AssistantScreen.tsx', 'dynamic'],
  ]
  const atoms: [number[], string[]][] = [
    [[0], ['entry-only.ts']],
    [[1], ['app/(tabs)/assistant.tsx']],
    [[2], ['app/(tabs)/search.tsx']],
    [[3], ['components/screens/assistant/AssistantScreen.tsx', 'screen-only.ts']],
    [[2, 3], ['cards.ts']],
  ]
  const required = (merged: { requiredChunksByEntryPath: Map<string, Atom[]> }, entry: string) =>
    merged.requiredChunksByEntryPath.get(at(entry))!.flatMap(names).sort()

  it('the route requires the chunks of its lazy screen; grouping and every other entry stay as planned', () => {
    const plain = mergeGranularChunkPlan(makePlan(entries, atoms), context, { routeLazyScreens: [] })
    const merged = mergeGranularChunkPlan(makePlan(entries, atoms), context)
    // Без объявления чанк экрана в набор роута не входит: он приходит после начала гидрации.
    expect(required(plain, 'app/(tabs)/assistant.tsx')).toEqual(['app/(tabs)/assistant.tsx'])
    expect(required(merged, 'app/(tabs)/assistant.tsx')).toEqual([
      'app/(tabs)/assistant.tsx', 'cards.ts', 'components/screens/assistant/AssistantScreen.tsx', 'screen-only.ts',
    ])
    // Сам экран, соседний роут и входной файл требуют то же, что и без объявления.
    for (const entry of ['entry.js', 'app/(tabs)/search.tsx', 'components/screens/assistant/AssistantScreen.tsx']) {
      expect([entry, required(merged, entry)]).toEqual([entry, required(plain, entry)])
    }
    // Состав чанков не меняется: объявление не добавляет владельцев модулям.
    const shape = (plan: { chunks: Atom[] }) => plan.chunks.map((chunk) => names(chunk).sort().join(',')).sort()
    expect(shape(merged)).toEqual(shape(plain))
    // Набор без повторов: общий чанк входит один раз.
    const own = merged.requiredChunksByEntryPath.get(at('app/(tabs)/assistant.tsx'))
    expect(new Set(own).size).toBe(own.length)
  })

  it('a build without the screen (feature compiled out) is left untouched', () => {
    const flagOff: [string, 'initial' | 'dynamic'][] = entries.slice(0, 3)
    const merged = mergeGranularChunkPlan(makePlan(flagOff, atoms.slice(0, 3)), context)
    expect(required(merged, 'app/(tabs)/assistant.tsx')).toEqual(['app/(tabs)/assistant.tsx'])
  })

  it('every declared pair names a route that loads exactly that screen through lazyHydratedInPlace', () => {
    const repo = path.resolve(__dirname, '../..')
    expect(ROUTE_EAGER_LAZY_SCREENS.length).toBeGreaterThan(0)
    for (const [route, screen] of ROUTE_EAGER_LAZY_SCREENS) {
      expect([route, fs.existsSync(path.join(repo, route))]).toEqual([route, true])
      expect([screen, fs.existsSync(path.join(repo, screen))]).toEqual([screen, true])
      const source = fs.readFileSync(path.join(repo, route), 'utf8')
      // Доставка чанка в HTML имеет смысл только вместе с синхронным чтением готового модуля.
      expect([route, source.includes('lazyHydratedInPlace')]).toEqual([route, true])
      expect([route, source.includes(`import('@/${screen.replace(/\.tsx?$/, '')}')`)]).toEqual([route, true])
    }
  })
})

describe('route foreign budget (#3316)', () => {
  const homeMapPlan = (engineBytes: number) => {
    const plan = makePlan(
      [['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['app/map.tsx', 'dynamic'], ['app/places.tsx', 'dynamic']],
      [[[1, 2, 3], ['gradient.ts']], [[2, 3], ['mapEngine.ts']]],
    )
    setFactory(plan, 'gradient.ts', 400)
    setFactory(plan, 'mapEngine.ts', engineBytes)
    return plan
  }

  it('pins the budget the committed bundle ceilings were measured with', () => {
    expect(ROUTE_FOREIGN_BUDGET_BYTES).toBe(128 * KB)
  })

  it('does not hand a route a large group for the sake of a small one it shares', () => {
    // The audited case: the home page reaches a 0.4 KB gradient the map routes
    // use too. The route sets are 2/3 alike, so the similarity merge shipped the
    // whole map file to the home page.
    const plan = homeMapPlan(150 * KB)
    const merged = mergeGranularChunkPlan(plan, context)
    expect(chunkOf(merged, 'gradient.ts')).not.toBe(chunkOf(merged, 'mapEngine.ts'))
    expect(merged.requiredChunksByEntryPath.get(at('app/index.tsx')).map(names)).toEqual([['gradient.ts']])
    expect(foreignByRoute(plan, merged).get('app/index.tsx')).toBe(0)
  })

  it('saves the request when the foreign code fits the budget', () => {
    const plan = homeMapPlan(100 * KB)
    const merged = mergeGranularChunkPlan(plan, context)
    expect(chunkOf(merged, 'gradient.ts')).toBe(chunkOf(merged, 'mapEngine.ts'))
    expect(foreignByRoute(plan, merged).get('app/index.tsx')).toBe(100 * KB)
  })

  it('counts the budget per route across all its shared files', () => {
    const plan = makePlan(
      [['entry.js', 'initial'], ...['home', 'a', 'b', 'c'].map((name): [string, 'dynamic'] => [`app/${name}.tsx`, 'dynamic'])],
      [[[1, 2, 3, 4], ['base.ts']], [[2, 3], ['first.ts']], [[3, 4], ['second.ts']]],
    )
    setFactory(plan, 'base.ts', 3000)
    setFactory(plan, 'first.ts', 80 * KB)
    setFactory(plan, 'second.ts', 80 * KB)
    const merged = mergeGranularChunkPlan(plan, context)
    // Either group alone fits beside base.ts; both would give home 160 KB.
    expect(chunkOf(merged, 'first.ts')).toBe(chunkOf(merged, 'base.ts'))
    expect(chunkOf(merged, 'second.ts')).not.toBe(chunkOf(merged, 'base.ts'))
    expect(foreignByRoute(plan, merged).get('app/home.tsx')).toBe(80 * KB)
  })

  it('spends the budget on the cheapest foreign bytes per saved request first', () => {
    const plan = makePlan(
      [['entry.js', 'initial'], ...['a', 'b', 'c', 'd'].map((name): [string, 'dynamic'] => [`app/${name}.tsx`, 'dynamic'])],
      [[[1, 2, 3, 4], ['base.ts']], [[1, 2, 3], ['small.ts']], [[1, 2], ['large.ts']]],
    )
    setFactory(plan, 'base.ts', 3000)
    setFactory(plan, 'small.ts', 10 * KB)
    setFactory(plan, 'large.ts', 100 * KB)
    // base+small: 10 KB to d for three requests; base+large: 200 KB for two.
    // Taking large first would leave no room for small on d (110 KB > 105 KB).
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 105 * KB })
    expect(chunkOf(merged, 'small.ts')).toBe(chunkOf(merged, 'base.ts'))
    expect(chunkOf(merged, 'large.ts')).not.toBe(chunkOf(merged, 'base.ts'))
    const roomy = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 110 * KB })
    expect(chunkOf(roomy, 'large.ts')).toBe(chunkOf(roomy, 'base.ts'))
  })

  it('never merges groups that share no route: there is no request to save', () => {
    const plan = makePlan(
      [['entry.js', 'initial'], ...['a', 'b', 'c', 'd'].map((name): [string, 'dynamic'] => [`app/${name}.tsx`, 'dynamic'])],
      [[[1, 2], ['ab.ts']], [[3, 4], ['cd.ts']]],
    )
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: Infinity })
    expect(chunkOf(merged, 'ab.ts')).not.toBe(chunkOf(merged, 'cd.ts'))
  })

  it('looks at a refused pair once instead of rescanning every pair after each refusal', () => {
    // Forty groups meet on one hub route and each has a route of its own: every
    // pair saves a request there, and the budget refuses all 780 of them.
    const groups = 40
    const plan = makePlan(
      [['entry.js', 'initial'], ['app/hub.tsx', 'dynamic'], ...Array.from({ length: groups }, (_, index): [string, 'dynamic'] => [`app/r${index}.tsx`, 'dynamic'])],
      Array.from({ length: groups }, (_, index): [number[], string[]] => [[1, 2 + index], [`g${index}.ts`]]),
    )
    for (let index = 0; index < groups; index += 1) setFactory(plan, `g${index}.ts`, 3000)
    const stats = { quotes: 0, candidates: 0 }
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 1000, stats })
    expect(merged.chunks.filter(isShared)).toHaveLength(groups)
    const pairs = (groups * (groups - 1)) / 2
    expect(stats).toEqual({ quotes: pairs, candidates: pairs })
  })

  it.each([1, 21, 144])('re-quotes only the pairs of a merged group on a random plan (seed %i)', (seed) => {
    const stats = { quotes: 0, candidates: 0 }
    const merged = mergeGranularChunkPlan(randomPlan(seed), context, { routeForeignBudgetBytes: 50 * KB, stats })
    // At most 40 groups on the HTML-route pass, then the same bound again for
    // lazy import() groups that share no route (#3375).
    const merges = 40 - merged.chunks.filter(isShared).length
    expect(merges).toBeGreaterThan(0)
    expect(stats.quotes).toBeLessThanOrEqual(2 * ((40 * 39) / 2 + merges * 39))
    expect(stats.candidates).toBeLessThanOrEqual(stats.quotes)
  })

  it.each([1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233])('holds the budget, one file per owner set and closed requirements on a random plan (seed %i)', (seed) => {
    const budget = 50 * KB
    const plan = randomPlan(seed)
    const merged = mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: budget })
    const shared = merged.chunks.filter(isShared)
    expect(shared.length).toBeLessThan(40)
    expect(new Set(shared.map((chunk: Atom) => chunk.ownerEntries)).size).toBe(shared.length)
    for (const [route, foreign] of foreignByRoute(plan, merged)) {
      expect({ route, withinBudget: foreign <= budget }).toEqual({ route, withinBudget: true })
    }
    plan.entryPoints.forEach((entry, index) => {
      const required = merged.requiredChunksByEntryPath.get(entry.module.path)
      for (const [module, consumers] of plan.dependentEntriesByModule) {
        if ((consumers & (1n << BigInt(index))) !== 0n) {
          expect(required.filter((chunk: Atom) => chunk.modules.has(module))).toHaveLength(1)
        }
      }
    })
    const reordered = { ...plan, rawAtoms: [...plan.rawAtoms].reverse() }
    expect(snapshotPlan(mergeGranularChunkPlan(reordered, context, { routeForeignBudgetBytes: budget }))).toEqual(snapshotPlan(merged))
  })
})

describe('byte-pinned route isolation (#3527)', () => {
  const policy = {
    htmlRoutes: true, maxRequests: 27, maxBrotliKB: 1000, tolerancePct: 0,
    maxRequestsByRoute: { 'pinned.html': 4, 'index.html': 6 },
    maxBrotliBytesByRoute: { 'index.html': 478020 },
  }

  it('reserves the available foreign-byte allowance for a merge that brings an over-pin route within its request limit', async () => {
    const routes = ['index', 'pinned', 'other', 'left', 'right']
    const plan = makePlan(
      [['entry.js', 'initial'], ...routes.map((route): [string, 'dynamic'] => [`app/${route}.tsx`, 'dynamic']), ['lazy.ts', 'dynamic']],
      [
        [[0], ['entry.js']],
        [[1], ['app/index.tsx']],
        [[2], ['app/pinned.tsx']],
        [[3, 4, 5], ['wide.ts']],
        [[4, 5], ['cheap.ts']],
        [[2, 3], ['overPin.ts']],
        [[2, 6], ['pinRelief.ts']],
      ],
    )
    for (const file of ['wide.ts', 'overPin.ts']) setFactory(plan, file, 11000)
    setFactory(plan, 'cheap.ts', 7500)
    setFactory(plan, 'pinRelief.ts', 6000)

    const merged = await withPolicy(policy, async () => mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 10000 }))
    expect(chunkOf(merged, 'pinRelief.ts')).toBe(chunkOf(merged, 'overPin.ts'))
    expect(chunkOf(merged, 'cheap.ts')).not.toBe(chunkOf(merged, 'wide.ts'))
    // The named route file and one shared group, plus the initial bundle and runtime.
    expect(merged.requiredChunksByEntryPath.get(at('app/pinned.tsx'))).toHaveLength(2)
  })

  it('retries a stranded request pin only when the alternative satisfies every pin (#4258)', async () => {
    const routes = ['index', 'pinned', 'other', 'left', 'right']
    const plan = makePlan(
      [['entry.js', 'initial'], ...routes.map((route): [string, 'dynamic'] => [`app/${route}.tsx`, 'dynamic'])],
      [
        [[0], ['entry.js']],
        ...routes.map((route, i): [number[], string[]] => [[i + 1], [`app/${route}.tsx`]]),
        [[2, 3, 4], ['a.ts']],
        [[2, 3, 5], ['b.ts']],
        [[3, 4], ['c.ts']],
      ],
    )
    setFactory(plan, 'a.ts', 6000)
    setFactory(plan, 'b.ts', 6000)
    setFactory(plan, 'c.ts', 7000)
    const merge = (index: number, reserve = 0) => withPolicy({
      ...policy, requestPinReserve: reserve,
      maxRequestsByRoute: { 'index.html': index, 'pinned.html': 4 + reserve, 'other.html': 5 + reserve },
    }, async () => mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 10000 }))

    // A+C costs less but strands pinned at five requests. A+B helps both
    // pinned and other, and adding C to that pair would exceed 10 KB.
    const rescued = await merge(6)
    expect(chunkOf(rescued, 'a.ts')).toBe(chunkOf(rescued, 'b.ts'))
    expect(chunkOf(rescued, 'a.ts')).not.toBe(chunkOf(rescued, 'c.ts'))
    expect(rescued.requiredChunksByEntryPath.get(at('app/pinned.tsx'))).toHaveLength(2)
    // Already within the hard pins, or an impossible third pin: keep A+C.
    for (const original of [await merge(7, 1), await merge(2)]) {
      expect(chunkOf(original, 'a.ts')).toBe(chunkOf(original, 'c.ts'))
      expect(chunkOf(original, 'a.ts')).not.toBe(chunkOf(original, 'b.ts'))
    }
  })

  it('rescues two hard pins without spending foreign bytes on reserve-only coverage (#5297)', async () => {
    const routes = ['index', 'pinned', 'other', 'left', 'middle', 'right', 'tail', 'unrelated']
    const plan = makePlan(
      [['entry.js', 'initial'], ...routes.map((route): [string, 'dynamic'] => [`app/${route}.tsx`, 'dynamic'])],
      [
        [[0], ['entry.js']],
        ...routes.map((route, i): [number[], string[]] => [[i + 1], [`app/${route}.tsx`]]),
        [[2, 3, 4, 5, 6], ['a.ts']],
        [[2, 3, 7], ['b.ts']],
        [[3, 4, 5, 6], ['c.ts']],
      ],
    )
    setFactory(plan, 'a.ts', 3000)
    setFactory(plan, 'b.ts', 4000)
    setFactory(plan, 'c.ts', 9000)
    const merge = (pinned: number, other: number, index = 6, input = plan) => withPolicy({
      ...policy, requestPinReserve: 2,
      maxRequestsByRoute: { 'index.html': index, 'pinned.html': pinned, 'other.html': other,
        'left.html': 5, 'middle.html': 5, 'right.html': 5 },
    }, async () => mergeGranularChunkPlan(input, context, { routeForeignBudgetBytes: 10000 }))

    // A+C costs 9 KB, relieves one actual deficit and three reserve-only
    // routes. Both normal strategies (and pricing reserve pressure alone)
    // prefer it to the 15 KB A+B merge. A+B relieves two hard deficits;
    // C cannot then join within the 10 KB allowance on tail.
    const rescued = await merge(4, 5)
    expect(chunkOf(rescued, 'a.ts')).toBe(chunkOf(rescued, 'b.ts'))
    expect(chunkOf(rescued, 'a.ts')).not.toBe(chunkOf(rescued, 'c.ts'))
    expect(rescued.requiredChunksByEntryPath.get(at('app/pinned.tsx'))).toHaveLength(2)
    expect(rescued.requiredChunksByEntryPath.get(at('app/other.tsx'))).toHaveLength(3)
    expect(rescued.requiredChunksByEntryPath.get(at('app/unrelated.tsx')).flatMap(names)).toEqual(['app/unrelated.tsx'])
    const foreign = foreignByRoute(plan, rescued)
    for (const route of ['index', 'pinned', 'other', 'unrelated']) expect(foreign.get(`app/${route}.tsx`)).toBe(0)
    for (const bytes of foreign.values()) expect(bytes).toBeLessThanOrEqual(10000)
    const reordered = { ...plan, rawAtoms: [...plan.rawAtoms].reverse() }
    expect(snapshotPlan(await merge(4, 5, 6, reordered))).toEqual(snapshotPlan(rescued))
    // Already-fitting first plan and impossible isolated pin retain their
    // original grouping, never a partial rescue with a remaining hard breach.
    for (const unchanged of [await merge(5, 6), await merge(4, 5, 2)]) {
      expect(chunkOf(unchanged, 'a.ts')).toBe(chunkOf(unchanged, 'c.ts'))
      expect(chunkOf(unchanged, 'a.ts')).not.toBe(chunkOf(unchanged, 'b.ts'))
    }
  })

  // #3534: the plan aims at pin - eager.requestPinReserve, so raising every pin by the
  // reserve keeps the planned chunks and leaves the guard that many requests for merge noise.
  it('plans against the pin minus requestPinReserve: pins + reserve give the plan of the bare pins', async () => {
    const routes = ['index', 'pinned', 'other', 'left', 'right']
    const plan = makePlan(
      [['entry.js', 'initial'], ...routes.map((route): [string, 'dynamic'] => [`app/${route}.tsx`, 'dynamic']), ['lazy.ts', 'dynamic']],
      [
        [[0], ['entry.js']],
        [[1], ['app/index.tsx']],
        [[2], ['app/pinned.tsx']],
        [[3, 4, 5], ['wide.ts']],
        [[4, 5], ['cheap.ts']],
        [[2, 3], ['overPin.ts']],
        [[2, 6], ['pinRelief.ts']],
      ],
    )
    for (const file of ['wide.ts', 'overPin.ts']) setFactory(plan, file, 11000)
    setFactory(plan, 'cheap.ts', 7500)
    setFactory(plan, 'pinRelief.ts', 6000)
    const raised = (reserve: number) => ({
      ...policy, requestPinReserve: reserve, maxRequests: policy.maxRequests + reserve,
      maxRequestsByRoute: Object.fromEntries(Object.entries(policy.maxRequestsByRoute).map(([route, pin]) => [route, pin + reserve])),
    })
    const bare = await withPolicy(policy, async () => mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 10000 }))
    const reserved = await withPolicy(raised(2), async () => mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 10000 }))
    expect(snapshotPlan(reserved)).toEqual(snapshotPlan(bare))
    // Without the reserve the raised pins are planning targets themselves: the relieving merge is no longer urgent.
    const unreserved = await withPolicy({ ...raised(2), requestPinReserve: 0 }, async () =>
      mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 10000 }))
    expect(chunkOf(unreserved, 'pinRelief.ts')).not.toBe(chunkOf(unreserved, 'overPin.ts'))
  })

  it('rejects a requestPinReserve that is not a non-negative integer', async () => {
    const plan = makePlan([['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['app/pinned.tsx', 'dynamic']],
      [[[0], ['entry.js']], [[1], ['app/index.tsx']], [[2], ['app/pinned.tsx']], [[1, 2], ['both.ts']]])
    for (const reserve of [-1, 1.5, '2']) {
      await expect(withPolicy({ ...policy, requestPinReserve: reserve }, async () => mergeGranularChunkPlan(plan, context)))
        .rejects.toThrow('eager.requestPinReserve must be a non-negative integer')
    }
  })

  it('keeps exact-byte and rounded-KiB routes free of foreign factories through both greedy merging and tiny packing', async () => {
    const plan = makePlan(
      [
        ['entry.js', 'initial'], ['app/(tabs)/index.tsx', 'dynamic'], ['app/(tabs)/index.web.tsx', 'dynamic'],
        ['app/(tabs)/detail/index.tsx', 'dynamic'], ['app/(tabs)/ordinary.tsx', 'dynamic'], ['lazy.ts', 'dynamic'],
      ],
      [
        [[0], ['entry.js']],
        [[2], ['app/(tabs)/index.web.tsx']],
        [[3], ['app/(tabs)/detail/index.tsx']],
        [[2, 3, 4, 5], ['common.ts']],
        [[4, 5], ['tiny.ts']],
      ],
    )
    setFactory(plan, 'common.ts', 10000)
    setFactory(plan, 'tiny.ts', 512)
    const merged = await withPolicy({
      ...policy,
      maxRequestsByRoute: { 'index.html': 6, 'detail.html': 6 },
      maxBrotliKBByRoute: { '(tabs)/detail.html': 558 },
    }, async () => mergeGranularChunkPlan(plan, context))
    expect(chunkOf(merged, 'tiny.ts')).not.toBe(chunkOf(merged, 'common.ts'))
    expect(merged.requiredChunksByEntryPath.get(at('app/(tabs)/index.web.tsx')).flatMap(names))
      .toEqual(expect.arrayContaining(['app/(tabs)/index.web.tsx', 'common.ts']))
    expect(merged.requiredChunksByEntryPath.get(at('app/(tabs)/index.web.tsx')).flatMap(names)).not.toContain('tiny.ts')
    expect(merged.requiredChunksByEntryPath.get(at('app/(tabs)/detail/index.tsx')).flatMap(names)).not.toContain('tiny.ts')
    expect(merged.requiredChunksByEntryPath.get(at('app/(tabs)/ordinary.tsx')).flatMap(names)).toContain('tiny.ts')
  })

  it('can absorb a layout facade only into a shared file required by the same routes', async () => {
    const layout = 'app/(tabs)/_layout.tsx'
    const home = 'app/(tabs)/index.tsx'
    const outside = 'app/outside.tsx'
    const plan = makePlan(
      [['entry.js', 'initial'], [layout, 'dynamic'], [home, 'dynamic'], [outside, 'dynamic'], ['lazy.ts', 'dynamic']],
      [
        [[0], ['entry.js']],
        [[1], [layout]],
        [[2], [home]],
        [[3], [outside]],
        [[1, 4], ['sameScope.ts']],
        [[1, 3], ['alsoOutside.ts']],
      ],
    )
    for (const file of [layout, home, outside, 'sameScope.ts', 'alsoOutside.ts']) setFactory(plan, file, 5000)
    const merged = await withPolicy({
      ...policy,
      maxRequestsByRoute: { 'index.html': 6 },
    }, async () => mergeGranularChunkPlan(plan, context, { routeForeignBudgetBytes: 0 }))
    expect(chunkOf(merged, layout)).toBe(chunkOf(merged, 'sameScope.ts'))
    expect(chunkOf(merged, layout)?.ownerEntries).toBe(1n << 1n)
    expect(chunkOf(merged, layout)).not.toBe(chunkOf(merged, 'alsoOutside.ts'))
    expect(chunkOf(merged, home)).not.toBe(chunkOf(merged, layout))
    expect(merged.requiredChunksByEntryPath.get(at(layout)).flatMap(names)).toContain(layout)
    expect(merged.requiredChunksByEntryPath.get(at(outside)).flatMap(names)).not.toContain(layout)
  })

  it('includes an attached lazy screen when deciding which factories a protected route needs during hydration', async () => {
    const home = 'app/index.tsx'
    const screen = 'components/Screen.tsx'
    const plan = makePlan(
      [['entry.js', 'initial'], [home, 'dynamic'], ['app/map.tsx', 'dynamic'], [screen, 'dynamic'], ['lazy.ts', 'dynamic']],
      [
        [[0], ['entry.js']],
        [[1], [home]],
        [[3], [screen]],
        [[2, 3], ['screenAndMap.ts']],
        [[2, 4], ['mapOnly.ts']],
      ],
    )
    setFactory(plan, 'screenAndMap.ts', 10000)
    setFactory(plan, 'mapOnly.ts', 1000)
    const merged = await withPolicy({
      ...policy,
      maxRequestsByRoute: { 'index.html': 7 },
    }, async () => mergeGranularChunkPlan(plan, context, { routeLazyScreens: [[home, screen]] }))
    expect(merged.requiredChunksByEntryPath.get(at(home)).flatMap(names))
      .toEqual(expect.arrayContaining([home, screen, 'screenAndMap.ts']))
    expect(merged.requiredChunksByEntryPath.get(at(home)).flatMap(names)).not.toContain('mapOnly.ts')
    expect(merged.requiredChunksByEntryPath.get(at('app/map.tsx')).flatMap(names)).toContain('mapOnly.ts')
  })

  // #3680: /assistant has a byte row and delivers its lazy screen in its own HTML. Isolated, it
  // forbade every merge of the code the screen shares with other routes, and those routes paid in
  // requests (SSR export with the assistant: 297 files, four request pins red).
  describe('a route held by an active variant (#3680)', () => {
    const home = 'app/index.tsx'
    const route = 'app/assistant.tsx'
    const screen = 'components/Screen.tsx'
    const variantPolicy = (withVariant: boolean): Policy => ({
      ...policy,
      maxRequestsByRoute: { 'index.html': 7, 'assistant.html': 7 },
      maxBrotliKBByRoute: { 'assistant.html': 394.3 },
      ...(withVariant
        ? { routeVariants: { 'assistant.html': { whenEntry: screen, whenHtml: 'data-testid="screen"', maxRequests: 9, maxBrotliKB: 578.9, maxExtraFiles: 0 } } }
        : {}),
    })
    const planWith = (screenInBuild: boolean) => {
      const entries: [string, 'initial' | 'dynamic'][] = [
        ['entry.js', 'initial'], [home, 'dynamic'], [route, 'dynamic'], ['app/map.tsx', 'dynamic'], ['lazy.ts', 'dynamic'],
        ...(screenInBuild ? [[screen, 'dynamic'] as [string, 'dynamic']] : []),
      ]
      const plan = makePlan(entries, [
        [[0], ['entry.js']],
        [[1], [home]],
        [[2], [route]],
        [[3], ['app/map.tsx']],
        ...(screenInBuild ? [[[5], [screen]] as [number[], string[]]] : []),
        // Shared by the map and the screen when the build has it; otherwise by the map and a lazy entry.
        [screenInBuild ? [3, 5] : [3, 4], ['screenAndMap.ts']],
        [[3, 4], ['mapOnly.ts']],
        [[2, 3], ['routeAndMap.ts']],
      ])
      setFactory(plan, 'screenAndMap.ts', 10000)
      setFactory(plan, 'mapOnly.ts', 3000)
      setFactory(plan, 'routeAndMap.ts', 3000)
      return plan
    }
    const merge = (screenInBuild: boolean, withVariant: boolean) =>
      withPolicy(variantPolicy(withVariant), async () => mergeGranularChunkPlan(planWith(screenInBuild), context, { routeLazyScreens: [[route, screen]] }))
    const delivered = (merged: { requiredChunksByEntryPath: Map<string, Atom[]> }) =>
      merged.requiredChunksByEntryPath.get(at(route))!.flatMap(names)

    it('is priced as an ordinary route: the code its screen shares may merge with code the route does not reach', async () => {
      const merged = await merge(true, true)
      expect(chunkOf(merged, 'screenAndMap.ts')).toBe(chunkOf(merged, 'mapOnly.ts'))
      // The screen still arrives with the route, and the merged file brings the map's own code along.
      expect(delivered(merged)).toEqual(expect.arrayContaining([route, screen, 'screenAndMap.ts', 'mapOnly.ts']))
      // The map loads its route file and one shared file.
      expect(merged.requiredChunksByEntryPath.get(at('app/map.tsx'))).toHaveLength(2)
    })

    it('stays isolated while no variant holds it: the same build without the variant row keeps the groups apart', async () => {
      const merged = await merge(true, false)
      expect(chunkOf(merged, 'screenAndMap.ts')).not.toBe(chunkOf(merged, 'mapOnly.ts'))
      expect(delivered(merged)).not.toContain('mapOnly.ts')
    })

    it('stays isolated in the build without the screen: the declared variant is not active', async () => {
      const merged = await merge(false, true)
      // Nothing the route does not reach may join the group it loads.
      expect(chunkOf(merged, 'routeAndMap.ts')).not.toBe(chunkOf(merged, 'mapOnly.ts'))
      expect(delivered(merged)).toEqual(expect.arrayContaining([route, 'routeAndMap.ts']))
      expect(delivered(merged)).not.toContain('mapOnly.ts')
      expect(delivered(merged)).not.toContain('screenAndMap.ts')
    })

    it('leaves the other byte-pinned routes isolated in the build with the screen', async () => {
      const plan = planWith(true)
      // The home page starts to share a group with the map: it still takes none of the map's own code.
      const homeAndMap = { ownerEntries: 0b1010n, modules: new Set([mod('homeAndMap.ts')]) }
      plan.rawAtoms.push(homeAndMap)
      for (const module of homeAndMap.modules) plan.dependentEntriesByModule.set(module, homeAndMap.ownerEntries)
      setFactory(plan, 'homeAndMap.ts', 3000)
      const merged = await withPolicy(variantPolicy(true), async () => mergeGranularChunkPlan(plan, context, { routeLazyScreens: [[route, screen]] }))
      const homeFiles = merged.requiredChunksByEntryPath.get(at(home)).flatMap(names)
      expect(homeFiles).toContain('homeAndMap.ts')
      expect(homeFiles).not.toContain('mapOnly.ts')
      expect(homeFiles).not.toContain('screenAndMap.ts')
    })
  })

  it('keeps a marker-owned shared payload separate and reserves its placement key', async () => {
    const layout = 'app/_layout.tsx'
    const home = 'app/index.tsx'
    const catalog = 'app/catalog.tsx'
    const plan = makePlan(
      [['entry.js', 'initial'], [layout, 'dynamic'], [home, 'dynamic'], [catalog, 'dynamic']],
      [
        [[0], ['entry.js']],
        [[1], [layout]],
        [[2], [home]],
        [[3], [catalog]],
        [[1, 2, 3], ['catalogPayload.ts']],
        [[1, 2], ['otherHome.ts']],
        [[1, 3], ['otherCatalog.ts']],
      ],
    )
    setFactory(plan, 'catalogPayload.ts', 9000).output![0].data!.code += '/*catalog-budget-marker*/'
    setFactory(plan, 'otherHome.ts', 3500)
    setFactory(plan, 'otherCatalog.ts', 500)
    const merged: { chunks: Atom[]; requiredChunksByEntryPath: Map<string, Atom[]> } = await withPolicy({
      ...policy, maxRequestsByRoute: { 'index.html': 13 },
    }, async () => mergeGranularChunkPlan(plan, context), {
      '__shared:catalog': { marker: 'catalog-budget-marker' },
    })
    const markerChunk = chunkOf(merged, 'catalogPayload.ts')!
    expect(markerChunk.ownerEntries).toBe(0b1110n)
    expect(names(markerChunk)).toEqual(['catalogPayload.ts'])
    expect(merged.chunks.filter((chunk) => chunk.ownerEntries === markerChunk.ownerEntries)).toEqual([markerChunk])
    expect(merged.requiredChunksByEntryPath.get(at(catalog))).toContain(markerChunk)
    expect(chunkOf(merged, layout)?.ownerEntries).toBe(1n << 1n)
  })
})

// A negative budget refuses every priced merge: only identical route sets ship together.
const noRouteMerging = { routeForeignBudgetBytes: -1 }
function snapshotPlan(plan: { chunks: Atom[]; requiredChunksByEntryPath: Map<string, Atom[]> }) {
  return {
    chunks: plan.chunks.map((chunk) => [chunk.ownerEntries.toString(), names(chunk)]),
    required: [...plan.requiredChunksByEntryPath].map(([entry, chunks]) => [entry, chunks.map(names)]),
  }
}

// These are all codec consumers captured from the failing 889ab release, not
// merely the HTML route subset. The two quest context keys remain distinct.
function capturedSearchPlan() {
  const ai = [2077, 2773, 2895, 2970]
  const skeleton = [2077, 2670, 2970, 3464, 3466, 3488, 3497, 3508]
  const styles = [2077, 2322, 2430, 2472, 2473, 2670, 2773, 2895, 2965, 2970, 3369, 3464, 3466, 3488, 3497, 3508, 3582, 3772]
  const ids = [...styles, ...Array.from({ length: 7 }, (_, index) => 4000 + index), 9999]
  const indexOf = (id: number) => ids.indexOf(id) + 1
  const search = indexOf(2970)
  const entries: [string, 'initial' | 'dynamic'][] = [['entry.js', 'initial'], ...ids.map((id): [string, 'dynamic'] => [`app/${id}.tsx`, 'dynamic'])]
  const atoms: [number[], string[]][] = [
    [[0], ['entry.js']], [[search], ['app/2970.tsx']],
    [ai.map(indexOf), ['ai.ts']], [skeleton.map(indexOf), ['skeleton.ts']], [styles.map(indexOf), ['styles.ts']],
    ...Array.from({ length: 7 }, (_, index): [number[], string[]] => [[search, indexOf(4000 + index)], [`other-${index}.ts`]]),
  ]
  const plan = makePlan(entries, atoms)
  for (const atom of plan.rawAtoms) for (const module of atom.modules) module.output = [{ type: 'js/module', data: { code: factory(9000) } }]
  setFactory(plan, 'ai.ts', 466)
  setFactory(plan, 'skeleton.ts', 1484)
  setFactory(plan, 'styles.ts', 14144)
  // Every route requires the real initial bundle as well.
  plan.dependentEntriesByModule.set([...plan.rawAtoms[0].modules][0], (1n << BigInt(entries.length)) - 1n)
  return plan
}

function subsetPlan(sourceBytes = 466) {
  const plan = makePlan(
    [['entry.js', 'initial'], ['app/a.tsx', 'dynamic'], ['app/b.tsx', 'dynamic'], ['app/c.tsx', 'dynamic']],
    [[[1, 2], ['tiny.ts']], [[1, 2, 3], ['styles.ts']]],
  )
  setFactory(plan, 'tiny.ts', sourceBytes)
  setFactory(plan, 'styles.ts', 9000)
  return plan
}

describe('bounded tiny shared factories', () => {
  it('packs the captured 12-request search closure without adding a request to any codec consumer', () => {
    const plan = capturedSearchPlan()
    const unmeasured = makePlan(
      plan.entryPoints.map((entry) => [path.relative(ROOT, entry.module.path), entry.kind]),
      plan.rawAtoms.map((atom) => [[...plan.entryPoints.keys()].filter((index) => (atom.ownerEntries & (1n << BigInt(index))) !== 0n), names(atom)]),
    )
    unmeasured.dependentEntriesByModule.set([...unmeasured.rawAtoms[0].modules][0], (1n << BigInt(plan.entryPoints.length)) - 1n)
    const before = mergeGranularChunkPlan(unmeasured, context, noRouteMerging)
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    expect(before.requiredChunksByEntryPath.get(at('app/2970.tsx'))).toHaveLength(12)
    expect(merged.requiredChunksByEntryPath.get(at('app/2970.tsx'))).toHaveLength(10)
    expect(chunkOf(merged, 'ai.ts')).toBe(chunkOf(merged, 'styles.ts'))
    expect(chunkOf(merged, 'skeleton.ts')).toBe(chunkOf(merged, 'styles.ts'))
    expect(names(chunkOf(merged, 'entry.js'))).toEqual(['entry.js'])
    expect(names(chunkOf(merged, 'app/2970.tsx'))).toEqual(['app/2970.tsx'])
    expect(merged.requiredChunksByEntryPath.get(at('app/9999.tsx')).map(names)).toEqual([['entry.js']])
    for (const [entry, oldChunks] of before.requiredChunksByEntryPath) {
      const required = merged.requiredChunksByEntryPath.get(entry)
      expect(required.length).toBeLessThanOrEqual(oldChunks.length)
      for (const atom of plan.rawAtoms) for (const module of atom.modules) {
        const consumer = plan.entryPoints.findIndex((item) => item.module.path === entry)
        if ((plan.dependentEntriesByModule.get(module) & (1n << BigInt(consumer))) !== 0n) {
          expect(required.filter((chunk: Atom) => chunk.modules.has(module))).toHaveLength(1)
        }
      }
    }
  })

  it('uses real SDK graph modules and transformed output, without reading or executing raw source', () => {
    const { computeBitSetChunkPlan } = require(path.join(path.dirname(require.resolve('@expo/metro-config/package.json')), 'build/serializer/chunking/computeBitSetChunks.js'))
    const graphModule = (file: string, bytes = 200) => ({ ...mod(file), dependencies: new Map(), output: [{ type: 'js/module', data: { code: factory(bytes) } }], getSource: jest.fn(() => { throw new Error('Raw source must not be read') }) })
    const entry = graphModule('entry.js')
    const routes = ['a', 'b', 'c'].map((name) => graphModule(`app/${name}.tsx`))
    const tiny = graphModule('tiny.ts', 466)
    const styles = graphModule('styles.ts', 9000)
    for (const route of routes) entry.dependencies.set(route.path, { absolutePath: route.path, data: { data: { asyncType: 'async' } } })
    for (const route of routes) route.dependencies.set(styles.path, { absolutePath: styles.path, data: { data: { asyncType: null } } })
    for (const route of routes.slice(0, 2)) route.dependencies.set(tiny.path, { absolutePath: tiny.path, data: { data: { asyncType: null } } })
    const graph = { dependencies: new Map([entry, ...routes, tiny, styles].map((module) => [module.path, module])) }
    const plan = computeBitSetChunkPlan([entry], graph, { isLazyBundle: false })
    expect([...plan.rawAtoms.flatMap((atom: Atom) => [...atom.modules])]).toContain(tiny)
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    expect(chunkOf(merged, 'tiny.ts')).toBe(chunkOf(merged, 'styles.ts'))
    expect(tiny.getSource).not.toHaveBeenCalled()
    expect(styles.getSource).not.toHaveBeenCalled()
  })

  it('uses actual synchronous consumers rather than normalized owner labels', () => {
    const plan = subsetPlan()
    plan.rawAtoms[1].ownerEntries = 0b1100n
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    expect(chunkOf(merged, 'tiny.ts')).toBe(chunkOf(merged, 'styles.ts'))
    expect(chunkOf(merged, 'styles.ts').ownerEntries).toBe(0b1100n)
    expect(merged.requiredChunksByEntryPath.get(at('app/a.tsx'))).toContain(chunkOf(merged, 'styles.ts'))
  })

  it.each([0b1010n, 0b1000n])('requires consumer coverage even when owner labels are a superset (%s)', (consumers) => {
    const plan = subsetPlan()
    const target = [...plan.rawAtoms[1].modules][0]
    plan.dependentEntriesByModule.set(target, consumers)
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    expect(chunkOf(merged, 'tiny.ts')).not.toBe(chunkOf(merged, 'styles.ts'))
  })

  it.each(['oversize', 'utf8', 'unknown', 'script', 'virtual', 'named', 'initial'])('keeps %s factories outside packing', (kind) => {
    const plan = subsetPlan()
    const tiny = [...plan.rawAtoms[0].modules][0]
    if (kind === 'oversize') setFactory(plan, 'tiny.ts', 2049)
    if (kind === 'utf8') tiny.output = [{ type: 'js/module', data: { code: '雪'.repeat(700) } }]
    if (kind === 'unknown') delete tiny.output
    if (kind === 'script') tiny.output![0].type = 'js/script'
    if (kind === 'virtual') tiny.isVirtual = true
    if (kind === 'named') tiny.path = at('app/a.tsx')
    if (kind === 'initial') plan.rawAtoms[0].ownerEntries |= 1n
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    expect(chunkOf(merged, path.relative(ROOT, tiny.path))).not.toBe(chunkOf(merged, 'styles.ts'))
  })

  it('bounds cumulative extra factory bytes for each receiver consumer', () => {
    const plan = makePlan(
      [['entry.js', 'initial'], ...['a', 'b', 'c', 'd', 'receiver'].map((name): [string, 'dynamic'] => [`app/${name}.tsx`, 'dynamic'])],
      [[[1, 2], ['one.ts']], [[2, 3], ['two.ts']], [[3, 4], ['three.ts']], [[1, 2, 3, 4, 5], ['styles.ts']]],
    )
    for (const file of ['one.ts', 'two.ts', 'three.ts']) setFactory(plan, file, 1800)
    setFactory(plan, 'styles.ts', 9000)
    const merged = mergeGranularChunkPlan(plan, context, noRouteMerging)
    const receiver = merged.requiredChunksByEntryPath.get(at('app/receiver.tsx'))
    expect(receiver).toHaveLength(1)
    const extra = [...receiver[0].modules].filter((module: TestModule) => module.path !== at('styles.ts'))
    expect(extra).toHaveLength(2)
    expect(extra.reduce((bytes: number, module: TestModule) => bytes + Buffer.byteLength(module.output![0].data!.code!, 'utf8'), 0)).toBeLessThanOrEqual(4096)
    expect(merged.chunks).toHaveLength(2)
  })

  it('does not execute module factories and is deterministic for reordered inputs', () => {
    const plan = capturedSearchPlan()
    const modules = plan.rawAtoms.flatMap((atom) => [...atom.modules])
    const readers = modules.map((module) => module.getSource = jest.fn(() => { throw new Error('Do not execute source') }))
    const reordered = {
      ...plan,
      rawAtoms: [...plan.rawAtoms].reverse().map((atom) => ({ ...atom, modules: new Set([...atom.modules].reverse()) })),
      dependentEntriesByModule: new Map([...plan.dependentEntriesByModule].reverse()),
    }
    expect(snapshotPlan(mergeGranularChunkPlan(plan, context, noRouteMerging)))
      .toEqual(snapshotPlan(mergeGranularChunkPlan(reordered, context, noRouteMerging)))
    readers.forEach((reader) => expect(reader).not.toHaveBeenCalled())
  })
})


type ScriptAsset = {
  filename: string; type: string; source: string
  metadata: { entryChunks?: Record<string, string[]>; entryPaths: string[]; requires: string[]; modulePaths: string[]; isAsync: boolean; paths: Record<string, unknown> }
}
type PriorityState = { priorities: readonly string[] | undefined }
const fixtureHome = 'app/(tabs)/index.tsx'
const fixtureProfile = 'app/(tabs)/profile.tsx'
const fixtureDetail = 'app/(tabs)/detail.tsx'
const sdkRoot = path.dirname(require.resolve('@expo/metro-config/package.json'))
const { createGranularChunkingStrategy } = require(path.join(sdkRoot, 'build/serializer/chunking/createGranularChunkingStrategy'))
const { refineGranularChunkPlan, recordedSerialization, cloneSerializationInputs } = require('../../scripts/lib/granularChunkMerge')
const { prepareWebChunkMetadata } = require('../../scripts/lib/webChunkMetadataCodec')
const { registryFromSources } = require('../../scripts/lib/webChunkMetadataArtifact')
const { parseChunk } = require('../../scripts/lib/webChunkGraph')
const { getGranularModuleIdPriorities } = require('../../scripts/lib/granularModuleIdPriority')
const { getGranularAssetsForRoute } = require(path.join(path.dirname(require.resolve('@expo/cli/package.json')), 'build/src/start/server/metro/serializeHtml'))
const CountingSet = require('@expo/metro/metro/lib/CountingSet').default
const getPreludeCode = require('metro/private/lib/getPreludeCode').default

function entropy(bytes: number, seed: number) {
  let value = seed
  return Array.from({ length: bytes }, () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return String.fromCharCode(65 + ((value >>> 16) % 26))
  }).join('')
}

function serializedModule(file: string, body = '', edges: [string, string | null][] = []) {
  const code = `__d(function(g,r,i,a,m,e,d){${body}});`
  return {
    path: at(file), getSource: () => Buffer.from(code), inverseDependencies: new CountingSet(),
    dependencies: new Map(edges.map(([file, asyncType], index) => [String(index), {
      absolutePath: at(file), data: { key: String(index), name: file, data: { asyncType } },
    }])),
    output: [{ type: 'js/module', data: { code, lineCount: 1, map: [] } }],
  }
}

type SerializedModule = ReturnType<typeof serializedModule>

/** The raw plan with its test modules replaced by serializable ones. */
function serializedPlan(raw: ReturnType<typeof makePlan>, modules: Map<string, SerializedModule>) {
  return {
    ...raw,
    entryPoints: raw.entryPoints.map((entry) => ({ ...entry, module: modules.get(path.relative(ROOT, entry.module.path))! })),
    rawAtoms: raw.rawAtoms.map((atom) => ({ ...atom, modules: new Set([...atom.modules].map((module) => modules.get(path.relative(ROOT, module.path))!)) })),
    dependentEntriesByModule: new Map([...raw.dependentEntriesByModule].map(([module, owners]) => [modules.get(path.relative(ROOT, module.path))!, owners])),
    workerEntries: [] as SerializedModule[],
  }
}

/** Serializer context of a production web export over `modules`, with a recording ID allocator. */
function serializationContext(modules: Map<string, SerializedModule>) {
  const runtime = fs.readFileSync(require.resolve('metro-runtime/src/polyfills/require'), 'utf8')
  const script = (file: string, code: string) => ({ ...serializedModule(file), output: [{ type: 'js/script', data: { code, lineCount: code.split('\n').length, map: [] } }] })
  const preModules = [script('prelude.js', getPreludeCode({ isDev: false, globalPrefix: '' })), script('runtime.js', runtime)]
  const ids = new Map<string, number>()
  const calls: string[] = []
  const priorities = jest.fn(getGranularModuleIdPriorities)
  const context = {
    entryFile: at('entry.js'), preModules,
    graph: { dependencies: new Map([...modules.values()].map((module) => [module.path, module])), entryPoints: new Set([at('entry.js')]), transformOptions: { platform: 'web', customTransformOptions: { environment: 'client' } } },
    options: {
      projectRoot: ROOT, serverRoot: ROOT, dev: false, runModule: true, modulesOnly: false, globalPrefix: '', includeAsyncPaths: false,
      createModuleId(file: string) { calls.push(file); if (!ids.has(file)) ids.set(file, ids.size); return ids.get(file)! },
      getRunModuleStatement: (id: number) => `__r(${id});`,
      serializerOptions: { exporting: true, splitChunks: true, includeSourceMaps: false },
    },
    serializerConfig: { unstable_prepareWebChunkMetadata: prepareWebChunkMetadata, unstable_getGranularModuleIdPriorities: priorities, getModulesRunBeforeMainModule: () => [] as string[] },
    serializeChunkOptions: { chunkingStrategy: 'granular', includeSourceMaps: false },
  }
  return { context, ids, calls, priorities }
}

function serializationFixture(unrelated = false, worker = false) {
  const entries: [string, 'initial' | 'dynamic'][] = [
    ['entry.js', 'initial'], [fixtureHome, 'dynamic'], [fixtureDetail, 'dynamic'], [fixtureProfile, 'dynamic'],
    ['components/Inspector.tsx', 'dynamic'], ['components/Editor.tsx', 'dynamic'], ['app/_layout.tsx', 'dynamic'],
    ...(unrelated ? ['u', 'v', 'w'].map((name): [string, 'dynamic'] => [`app/${name}.tsx`, 'dynamic']) : []),
  ]
  const atoms: [number[], string[]][] = [
    ...entries.map(([file], index): [number[], string[]] => [[index], [file]]),
    [[1, 2, 3], ['core.ts', 'core-extra.ts']], [[3, 4, 5], ['private.ts']],
    ...(unrelated ? [[[7, 8], ['unrelated-x.ts']], [[8, 9], ['unrelated-y.ts']]] as [number[], string[]][] : []),
  ]
  const raw = makePlan(entries, atoms)
  const modules = new Map(raw.rawAtoms.flatMap((atom) => [...atom.modules]).map((module) => {
    const file = path.relative(ROOT, module.path)
    let body = 'e.value="route";'
    let edges: [string, string | null][] = []
    if (file === 'entry.js') { body = 'g.events.push("entry");'; edges = entries.slice(1).map(([file]) => [file, 'async']) }
    if (file === 'core.ts') body = `g.events.push("core");e.value="core";/*${entropy(6000, 1)}*/`
    if (file === 'core-extra.ts') body = `g.events.push("extra");e.value="extra";/*${entropy(2200, 2)}*/`
    if (file === 'private.ts') body = `g.events.push("private");e.value="private";/*${entropy(9000, 3)}*/`
    if ([fixtureHome, fixtureDetail].includes(file)) { body = 'e.value=r(d[0]).value+r(d[1]).value;'; edges = [['core.ts', null], ['core-extra.ts', null]] }
    if (file === fixtureProfile) { body = 'r(d[2]);e.value=r(d[0]).value+r(d[1]).value;'; edges = [['core.ts', null], ['private.ts', null], ['core-extra.ts', null]] }
    if (file.startsWith('components/')) edges = [['private.ts', null]]
    if (file === 'app/u.tsx') edges = [['unrelated-x.ts', null]]
    if (file === 'app/v.tsx') edges = [['unrelated-x.ts', null], ['unrelated-y.ts', null]]
    if (file === 'app/w.tsx') edges = [['unrelated-y.ts', null]]
    if (file === 'unrelated-x.ts') body = `e.value="x";/*${entropy(40000, 4)}*/`
    if (file === 'unrelated-y.ts') body = `e.value="y";/*${entropy(50000, 5)}*/`
    return [file, serializedModule(file, body, edges)] as const
  }))
  const plan = serializedPlan(raw, modules)
  if (worker) {
    const target = serializedModule('worker.js', 'e.value="worker";', [['core.ts', null]])
    modules.set('worker.js', target)
    plan.workerEntries.push(target)
    modules.get('entry.js')!.dependencies.set('worker', { absolutePath: target.path, data: { key: 'worker', name: 'worker.js', data: { asyncType: 'worker' } } })
  }
  return { plan: mergeGranularChunkPlan(plan, { options: { projectRoot: ROOT } }), ...serializationContext(modules), modules }
}

type Fixture = ReturnType<typeof serializationFixture>
async function emit(plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState): Promise<{ assets: ScriptAsset[]; priorities: readonly string[] | undefined }> {
  const strategy = createGranularChunkingStrategy(context)
  expect(typeof strategy.serializePlan).toBe('function') // Must use the reviewed installed extension, not a mock emitter.
  return strategy.serializePlan(plan, frozen)
}

function routeAssets(assets: ScriptAsset[], route: string) {
  return getGranularAssetsForRoute(assets, [at('app/_layout.tsx'), at(route)]) as ScriptAsset[]
}
function deliveredBrotli(assets: ScriptAsset[], route: string) {
  const sources = routeAssets(assets, route).map((asset) => Buffer.from(asset.source))
  return compressedSizesSync(sources, { workers: 1 }).reduce((sum: number, size: { brotli: number }) => sum + size.brotli, 0)
}

async function policyFor(unrelated = false): Promise<Policy> {
  const control = serializationFixture(unrelated)
  const baseline = await emit(control.plan, control.context)
  const homeBytes = deliveredBrotli(baseline.assets, fixtureHome)
  return {
    htmlRoutes: true, maxRequests: 27, maxBrotliKB: 1000, tolerancePct: 0,
    maxRequestsByRoute: {
      'index.html': routeAssets(baseline.assets, fixtureHome).length,
      'detail.html': routeAssets(baseline.assets, fixtureDetail).length,
      '(tabs)/profile/index.html': routeAssets(baseline.assets, fixtureProfile).length + 1,
    },
    maxBrotliBytesByRoute: { 'index.html': homeBytes - 1 },
  }
}

type Policy = {
  htmlRoutes: boolean; maxRequests: number; maxBrotliKB: number; tolerancePct: number
  requestPinReserve?: number | string
  maxRequestsByRoute: Record<string, number>; maxBrotliBytesByRoute: Record<string, number>; maxBrotliKBByRoute?: Record<string, number>
  routeVariants?: Record<string, { whenEntry: string; whenHtml: string; maxRequests: number; maxBrotliKB: number; maxExtraFiles: number }>
}
async function withPolicy<T>(policy: Policy, action: () => Promise<T>, chunks?: Record<string, { marker: string }>) {
  const exists = fs.existsSync
  const read = fs.readFileSync
  const file = at('config/bundle-budget.json')
  const existsSpy = jest.spyOn(fs, 'existsSync').mockImplementation((candidate: unknown) => candidate === file || exists(candidate))
  const readSpy = jest.spyOn(fs, 'readFileSync').mockImplementation((candidate: unknown, ...args: unknown[]) => candidate === file ? JSON.stringify({ eager: policy, chunks }) : Reflect.apply(read, fs, [candidate, ...args]))
  try { return await action() } finally { existsSpy.mockRestore(); readSpy.mockRestore() }
}

it('keeps both named editor layout wrappers when their eager coverage is identical', async () => {
  const rootLayout = 'app/_layout.tsx'
  const tabsLayout = 'app/(tabs)/_layout.tsx'
  const editor = 'app/(tabs)/travel/new.tsx'
  const shared = 'layoutShared.ts'
  const entries: [string, 'initial' | 'dynamic'][] = [
    ['entry.js', 'initial'], ...[rootLayout, tabsLayout, fixtureHome, editor].map((file): [string, 'dynamic'] => [file, 'dynamic']),
  ]
  const raw = makePlan(entries, [
    ...entries.map(([file], index): [number[], string[]] => [[index], [file]]),
    [[1, 2], [shared]],
  ])
  const modules = new Map([...entries.map(([file]) => file), shared].map((file) => {
    let edges: [string, string | null][] = []
    if (file === 'entry.js') edges = entries.slice(1).map(([entry]) => [entry, 'async'])
    if (file === rootLayout || file === tabsLayout) edges = [[shared, null]]
    return [file, serializedModule(file, 'e.value="route";', edges)] as const
  }))
  const policy = {
    htmlRoutes: true, maxRequests: 27, maxBrotliKB: 1000, tolerancePct: 0,
    maxRequestsByRoute: { 'index.html': 13 }, maxBrotliBytesByRoute: { 'index.html': 478020 },
  }
  const { context } = serializationContext(modules)
  const plan = await withPolicy(policy, async () => mergeGranularChunkPlan(serializedPlan(raw, modules), context))
  const { assets } = await emit(plan, context)
  const scripts: ScriptAsset[] = getGranularAssetsForRoute(assets, [rootLayout, tabsLayout, editor].map(at))
  const layouts = scripts.filter((asset) => /^_layout-[0-9a-f]+\.js$/.test(path.basename(asset.filename)))
  expect(layouts.map((asset) => asset.metadata.entryPaths).flat().sort()).toEqual([at(tabsLayout), at(rootLayout)].sort())
  expect(layouts.some((asset) => asset.metadata.modulePaths.includes(at(shared)))).toBe(true)

  const web = '/_expo/static/js/web/'
  const src = (asset: ScriptAsset) => web + path.basename(asset.filename)
  const sources = new Map(scripts.map((asset) => [path.basename(asset.filename), asset.source]))
  const editorHtml = `<html><head>${scripts.map((asset) => `<script src="${src(asset)}" defer></script>`).join('')}</head><body></body></html>`
  const { readNotFoundRegistrationBootChunks } = require('../../scripts/lib/expoStaticShell')
  const boot = readNotFoundRegistrationBootChunks(at('assets'), editorHtml, {
    readFileSync: (filename: string) => sources.get(path.basename(filename)),
  })
  expect(boot).toEqual(expect.arrayContaining(layouts.map(src)))
  expect(boot).not.toContain(src(scripts.find((asset) => asset.metadata.entryPaths.includes(at(editor)))!))
})

async function refined(policy: Policy, unrelated = false) {
  const fixture = serializationFixture(unrelated)
  const emissions: { plan: Fixture['plan']; assets: ScriptAsset[]; calls: number; frozen: PriorityState | undefined }[] = []
  const assets = await withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
    const result = await emit(plan, context, frozen)
    emissions.push({ plan, assets: result.assets, calls: fixture.calls.length, frozen })
    return result
  })) as ScriptAsset[]
  return { ...fixture, assets, emissions }
}

describe('measured single-split serialization', () => {
  let policy: Policy
  beforeAll(async () => { policy = await policyFor() })

  it('keeps ordinary greedy/tiny as the no-cut baseline and returns its identical asset array when no current byte constraint is violated', async () => {
    const wide = { ...policy, maxBrotliBytesByRoute: { 'index.html': 1000000 } }
    const normal = serializationFixture()
    const expected = await emit(normal.plan, normal.context)
    const result = await refined(wide)
    expect(result.emissions).toHaveLength(1)
    expect(result.assets).toBe(result.emissions[0].assets)
    expect(result.assets).toEqual(expected.assets)
    // The ordinary public dispatcher uses an unadorned merge function, so it
    // cannot invoke the optional late refiner or share a trial session.
    const ordinary = serializationFixture()
    const dispatcherContext = { ...ordinary.context, serializerConfig: {
      ...ordinary.context.serializerConfig,
      unstable_mergeGranularChunkPlan: (plan: Fixture['plan'], context: Fixture['context']) => mergeGranularChunkPlan(plan, context),
    } }
    const ordinaryAssets = await createGranularChunkingStrategy(dispatcherContext).serializeAsync()
    expect(result.assets).toEqual(ordinaryAssets)
    expect(chunkOf(result.plan, 'core.ts')).toBe(chunkOf(result.plan, 'private.ts'))
  })

  it('closes the actual eager-byte violation with one cut, preserving modules, original atoms, closure and named/initial files', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await refined(policy)
    expect(warn).not.toHaveBeenCalled() // A closed violation is not a warning (#3523).
    warn.mockRestore()
    const selected = result.emissions.find((emission) => emission.assets === result.assets)!
    expect(selected.frozen).toBeDefined()
    expect(selected.plan.chunks).toHaveLength(result.plan.chunks.length + 1)
    expect(chunkOf(selected.plan, 'core.ts')).not.toBe(chunkOf(selected.plan, 'private.ts'))
    expect(chunkOf(selected.plan, 'core.ts')).toBe(chunkOf(selected.plan, 'core-extra.ts'))
    const before = result.plan.chunks.flatMap((atom: Atom) => names(atom)).sort()
    expect(selected.plan.chunks.flatMap((atom: Atom) => names(atom)).sort()).toEqual(before)
    expect(new Set(selected.plan.chunks.map((atom: Atom) => atom.ownerEntries)).size).toBe(selected.plan.chunks.length)
    for (const [entry, chunks] of result.plan.requiredChunksByEntryPath) {
      const after = selected.plan.requiredChunksByEntryPath.get(entry)
      expect(after.length - chunks.length).toBeGreaterThanOrEqual(0)
      expect(after.length - chunks.length).toBeLessThanOrEqual(1)
    }
    for (const [route, foreign] of foreignByRoute(selected.plan, selected.plan)) {
      expect(foreign).toBeLessThanOrEqual(foreignByRoute(result.plan, result.plan).get(route)!)
      expect(foreign).toBeLessThanOrEqual(ROUTE_FOREIGN_BUDGET_BYTES)
    }
    for (const file of ['entry.js', fixtureHome, fixtureDetail, fixtureProfile]) expect(names(chunkOf(selected.plan, file))).toEqual(names(chunkOf(result.plan, file)))
    expect(deliveredBrotli(result.assets, fixtureHome)).toBeLessThanOrEqual(policy.maxBrotliBytesByRoute['index.html'])
    selected.plan.entryPoints.forEach((entry: { module: TestModule }, index: number) => {
      const required = selected.plan.requiredChunksByEntryPath.get(entry.module.path)
      for (const [module, owners] of selected.plan.dependentEntriesByModule) {
        if ((owners & (1n << BigInt(index))) !== 0n) expect(required.filter((chunk: Atom) => chunk.modules.has(module))).toHaveLength(1)
      }
    })
  })

  it('offers capture only the actual selected refinement plan and exact returned assets', async () => {
    const capture = jest.spyOn(require('../../scripts/lib/granularPackingReference'), 'captureSelectedPacking').mockImplementation(() => undefined)
    try {
      const result = await refined(policy)
      const winner = result.emissions.find((emission) => emission.assets === result.assets)!
      expect(winner.frozen).toBeDefined()
      expect(capture).toHaveBeenCalledTimes(1)
      const [selected, , assets, verified] = capture.mock.calls[0] as [Fixture['plan'], unknown, ScriptAsset[], boolean]
      expect(verified).toBe(true)
      expect(assets).toBe(winner.assets)
      expect(selected.chunks.map((chunk: Atom) => names(chunk).sort())).toEqual(winner.plan.chunks.map((chunk: Atom) => names(chunk).sort()))
    } finally { capture.mockRestore() }
  })

  it('chooses reduction of a currently violated byte cap over a larger unrelated raw relief', async () => {
    const constrained = await policyFor(true)
    const result = await refined(constrained, true)
    const selected = result.emissions.find((emission) => emission.assets === result.assets)!.plan
    expect(chunkOf(selected, 'core.ts')).not.toBe(chunkOf(selected, 'private.ts'))
    expect(chunkOf(selected, 'unrelated-x.ts')).toBe(chunkOf(selected, 'unrelated-y.ts'))
    expect(deliveredBrotli(result.assets, fixtureHome)).toBeLessThanOrEqual(constrained.maxBrotliBytesByRoute['index.html'])
    expect(result.emissions.length).toBeGreaterThan(2) // Evaluates eligible alternatives, not only a guessed top cut.
  })

  it('never calls the real allocator or recomputes home priorities after the complete baseline', async () => {
    const result = await refined(policy)
    const count = result.emissions[0].calls
    expect(result.emissions.length).toBeGreaterThan(1)
    expect(result.emissions.every((emission) => emission.calls === count)).toBe(true)
    expect(result.priorities).toHaveBeenCalledTimes(1)
    const selected = result.emissions.find((emission) => emission.assets === result.assets)!
    const wouldChange = getGranularModuleIdPriorities(selected.plan, result.context)
    expect(wouldChange).not.toEqual(result.priorities.mock.results[0].value)
    expect(selected.frozen!.priorities).toEqual(result.priorities.mock.results[0].value)
    expect(Object.isFrozen(selected.frozen!.priorities)).toBe(true)
    expect(result.assets).toBe(selected.assets) // No second emission after measuring the winner.
  })

  it('respects a tight normalized request cap even when another route has spare requests', async () => {
    const limited = { ...policy, maxRequestsByRoute: { ...policy.maxRequestsByRoute, '(tabs)/profile/index.html': policy.maxRequestsByRoute['(tabs)/profile/index.html'] - 1 } }
    const result = await refined(limited)
    expect(result.emissions).toHaveLength(1)
    expect(result.assets).toBe(result.emissions[0].assets)
  })

  it('names a request pin as the reason when every relieving cut would break it (#3523)', async () => {
    const fixture = serializationFixture()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    let baselineAssets: ScriptAsset[] = []
    const result = await withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
      const emitted = await emit(plan, context, frozen)
      if (!frozen) baselineAssets = emitted.assets
      else {
        // The trial's real script set for profile gains a file the planner did not price.
        const mapping = emitted.assets.find((asset) => asset.metadata.entryChunks !== undefined)!.metadata.entryChunks as Record<string, string[]>
        const extra = mapping[at(fixtureDetail)].find((file) => !mapping[at(fixtureProfile)].includes(file))!
        mapping[at(fixtureProfile)] = [...mapping[at(fixtureProfile)], extra]
      }
      return emitted
    }))
    const warnings = warn.mock.calls.map(([message]) => String(message))
    warn.mockRestore()
    expect(result).toBe(baselineAssets)
    expect(warnings).toEqual([expect.stringMatching(/no cut improved the plan\): index\.html routeExact \d+ > \d+ B; cuts refused for newly exceeding: request pin ×\d+$/)])
  })

  // #3534: merge noise inside eager.requestPinReserve is within the guard's pin, so it must not switch the
  // byte refinement off; the reserve is still not spent on a cut.
  const insideReserve = (profileRoom: number): Policy => ({
    ...policy, requestPinReserve: 2,
    maxRequestsByRoute: {
      'index.html': policy.maxRequestsByRoute['index.html'] + 1,
      'detail.html': policy.maxRequestsByRoute['detail.html'] + 1,
      '(tabs)/profile/index.html': policy.maxRequestsByRoute['(tabs)/profile/index.html'] - 1 + profileRoom + 2,
    },
  })

  it('refines a plan whose routes sit inside the request reserve without growing them (#3534)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await refined(insideReserve(1))
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
    expect(result.emissions.length).toBeGreaterThan(1)
    expect(deliveredBrotli(result.assets, fixtureHome)).toBeLessThanOrEqual(policy.maxBrotliBytesByRoute['index.html'])
    expect(routeAssets(result.assets, fixtureHome)).toHaveLength(policy.maxRequestsByRoute['index.html'])
    expect(routeAssets(result.assets, fixtureDetail)).toHaveLength(policy.maxRequestsByRoute['detail.html'])
  })

  it('refuses a cut that needs a request from the reserve of the pin (#3534)', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await refined(insideReserve(0))
    const warnings = warn.mock.calls.map(([message]) => String(message))
    warn.mockRestore()
    expect(result.assets).toBe(result.emissions[0].assets)
    expect(warnings).toEqual([expect.stringMatching(/^\[granular-chunks\] eager byte ceilings still exceeded after one-cut refinement \(no cut improved the plan\)/)])
  })

  // The pins describe the production configuration; a local or e2e export compiles in what its .env turns on
  // and may start above one. #3440 threw here and no such build could be exported at all.
  it('leaves a plan that is already above a request pin as planned instead of aborting the export', async () => {
    const over = { ...policy, maxRequestsByRoute: { ...policy.maxRequestsByRoute, 'detail.html': policy.maxRequestsByRoute['detail.html'] - 1 } }
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const result = await refined(over)
      // The byte pin of the home route is violated too, yet no cut is tried: one emission, its assets returned.
      expect(result.emissions).toHaveLength(1)
      expect(result.assets).toBe(result.emissions[0].assets)
      expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
        expect.stringMatching(new RegExp(`refinement skipped: .*detail\\.tsx \\((\\d+) > ${over.maxRequestsByRoute['detail.html']}\\)$`)),
      ])
    } finally { warn.mockRestore() }
  })

  it('supports the legacy rounded KiB constraint with the same actual-byte basis', async () => {
    const homeBytes = policy.maxBrotliBytesByRoute['index.html'] + 1
    const limitKB = Math.floor(homeBytes / 102.4 - 0.5) / 10
    const coarse = { ...policy, maxBrotliBytesByRoute: {}, maxBrotliKBByRoute: { 'index.html': limitKB } }
    const result = await refined(coarse)
    expect(result.emissions.find((emission) => emission.assets === result.assets)!.frozen).toBeDefined()
    const { roundedByteLimit } = require('../../scripts/lib/bundleBudgetReport')
    const limit = roundedByteLimit(limitKB)
    expect(homeBytes).toBeGreaterThan(limit)
    expect(deliveredBrotli(result.assets, fixtureHome)).toBeLessThanOrEqual(limit)
  })

  it.each([
    { entry: 'source', mode: 'missing' }, { entry: 'layout', mode: 'missing' },
    { entry: 'source', mode: 'empty' }, { entry: 'layout', mode: 'empty' },
    { entry: 'source', mode: 'wrong-owner' }, { entry: 'layout', mode: 'wrong-owner' },
    { entry: 'source', mode: 'unknown-file' }, { entry: 'layout', mode: 'unknown-file' },
    { entry: 'source', mode: 'duplicate-filename' },
  ])('rejects a $mode $entry mapping before pricing an accidental initial-only script set', async ({ entry, mode }) => {
    const fixture = serializationFixture()
    await expect(withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context']) => {
      const result = await emit(plan, context)
      const carrier = result.assets.find((asset) => asset.metadata.entryChunks)!
      const mapping = carrier.metadata.entryChunks!
      const mappingPath = at(entry === 'layout' ? 'app/_layout.tsx' : fixtureHome)
      if (mode === 'duplicate-filename') result.assets.push(result.assets[0])
      else if (mode === 'missing') delete mapping[mappingPath]
      else if (mode === 'empty') mapping[mappingPath] = []
      else if (mode === 'wrong-owner') mapping[mappingPath] = [carrier.filename]
      else mapping[mappingPath] = ['not-in-emitted-assets.js']
      return result
    }))).rejects.toThrow(mode === 'duplicate-filename' ? 'duplicate' : mode === 'missing' ? 'Missing source/layout' : 'Invalid source/layout root')
  })

  it('rejects an unknown-ID trial without leaking its mutations to the next trial or real allocator', async () => {
    const constrained = await policyFor(true)
    const fixture = serializationFixture(true)
    const original = fixture.modules.get('core.ts')!.output[0].data.code
    let rejected = false
    let validTrials = 0
    const result = await withPolicy(constrained, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
      if (frozen && !rejected) {
        rejected = true
        context.graph.dependencies.get(at('core.ts'))!.output[0].data.code = 'poisoned first trial'
        context.options.createModuleId(at('never-in-baseline.ts'))
        throw new Error('Strict lookup must have rejected this path')
      }
      if (frozen) {
        validTrials += 1
        expect(context.graph.dependencies.get(at('core.ts'))!.output[0].data.code).toBe(original)
      }
      return emit(plan, context, frozen)
    })) as ScriptAsset[]
    expect(rejected).toBe(true)
    expect(validTrials).toBeGreaterThan(0)
    expect(fixture.modules.get('core.ts')!.output[0].data.code).toBe(original)
    expect(fixture.ids.has(at('never-in-baseline.ts'))).toBe(false)
    expect(deliveredBrotli(result, fixtureHome)).toBeLessThanOrEqual(constrained.maxBrotliBytesByRoute['index.html'])
  })

  it('rejects a newly violated route byte cap rather than trading it for the original breach', async () => {
    const fixture = serializationFixture()
    const control = serializationFixture()
    const baseline = await emit(control.plan, control.context)
    const profileCap = deliveredBrotli(baseline.assets, fixtureProfile)
    const constrained = { ...policy, maxBrotliBytesByRoute: { ...policy.maxBrotliBytesByRoute, 'profile.html': profileCap } }
    let baselineAssets: ScriptAsset[] = []
    let trials = 0
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await withPolicy(constrained, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
      const emitted = await emit(plan, context, frozen)
      if (!frozen) baselineAssets = emitted.assets
      else {
        trials += 1
        const profile = emitted.assets.find((asset) => asset.metadata.modulePaths.includes(at(fixtureProfile)))!
        profile.source += `
/*${entropy(12000, 11)}*/`
      }
      return emitted
    }))
    expect(trials).toBeGreaterThan(0)
    expect(result).toBe(baselineAssets)
    // #3523: the over-ceiling plan and the ceiling that refused every relieving cut reach the export log.
    const warnings = warn.mock.calls.map(([message]) => String(message))
    warn.mockRestore()
    expect(warnings).toEqual([expect.stringMatching(/^\[granular-chunks\] eager byte ceilings still exceeded after one-cut refinement \(no cut improved the plan\): index\.html routeExact \d+ > \d+ B; cuts refused for newly exceeding: profile\.html routeExact ×\d+$/)])
  })

  it.each(['baseline', 'winning-trial'])('observes cancellation when the %s emitter promise resolves successfully', async (phase) => {
    const fixture = serializationFixture()
    const controller = new AbortController()
    const reason = new Error(`resolved ${phase} abort`)
    Object.assign(fixture.context, { signal: controller.signal })
    let successfulEmitterAbort = false
    await expect(withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
      const result = await emit(plan, context, frozen)
      if ((phase === 'baseline' && !frozen) || (phase === 'winning-trial' && frozen)) {
        if (frozen) expect(deliveredBrotli(result.assets, fixtureHome)).toBeLessThanOrEqual(policy.maxBrotliBytesByRoute['index.html'])
        controller.abort(reason)
        successfulEmitterAbort = true
      }
      return result // Resolves normally; the refiner must check the signal after await.
    }))).rejects.toBe(reason)
    expect(successfulEmitterAbort).toBe(true)
  })

  it('does not hide cancellation or an actual codec/serializer failure as an ineligible trial', async () => {
    for (const error of [Object.assign(new Error('cancelled'), { name: 'AbortError' }), new Error('codec mismatch')]) {
      const fixture = serializationFixture()
      await expect(withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
        if (frozen) throw error
        return emit(plan, context)
      }))).rejects.toBe(error)
    }
  })

  it('returns the normal baseline once when a mutating plugin or custom module filter is unsupported', async () => {
    for (const kind of ['plugin', 'filter']) {
      const fixture = serializationFixture()
      const plugin = jest.fn(({ premodules }: { premodules: unknown[] }) => premodules)
      if (kind === 'plugin') Object.assign(fixture.context.serializeChunkOptions, { unstable_beforeAssetSerializationPlugins: [plugin] })
      else Object.assign(fixture.context.options, { processModuleFilter: (module: TestModule) => module.path !== at('not-in-graph') })
      const outputs: ScriptAsset[][] = []
      const result = await withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
        expect(frozen).toBeUndefined()
        const result = await emit(plan, context)
        outputs.push(result.assets)
        return result
      }))
      expect(outputs).toHaveLength(1)
      expect(result).toBe(outputs[0])
    }
  })

  it('does not probe after a baseline hook mutates serializable graph or options state', async () => {
    const fixture = serializationFixture()
    const normalPriority = fixture.context.serializerConfig.unstable_getGranularModuleIdPriorities
    Object.assign(fixture.context.serializerConfig, { unstable_getGranularModuleIdPriorities: (plan: Fixture['plan'], context: Fixture['context']) => {
      context.graph.dependencies.get(at('core.ts'))!.output[0].data.code += '/*baseline hook mutation*/'
      return normalPriority(plan, context)
    } })
    const outputs: ScriptAsset[][] = []
    const result = await withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, async (plan: Fixture['plan'], context: Fixture['context'], frozen?: PriorityState) => {
      expect(frozen).toBeUndefined()
      const emitted = await emit(plan, context)
      outputs.push(emitted.assets)
      return emitted
    }))
    expect(outputs).toHaveLength(1)
    expect(result).toBe(outputs[0])
  })

  it('keeps registered dependency maps/codec closures correct and never executes foreign factories during serialization or eager loading', async () => {
    const result = await refined(policy)
    const registry = registryFromSources(result.assets.map((asset) => asset.source))
    expect(registry).not.toBeNull()
    for (const asset of result.assets) {
      const definitions = parseChunk(asset.source, registry)
      for (const [id, paths] of Object.entries(asset.metadata.paths)) {
        for (const [target, filenames] of Object.entries(paths as Record<string, string[]>)) expect(definitions.get(Number(id)).paths.get(Number(target))).toEqual(filenames)
      }
    }
    const sandbox = vm.createContext({ atob, events: [], document: { currentScript: null } })
    sandbox.global = sandbox
    for (const asset of routeAssets(result.assets, fixtureHome)) vm.runInContext(asset.source, sandbox)
    expect(sandbox.events).not.toContain('private')
    expect(sandbox.__r(result.ids.get(at(fixtureHome))).value).toBe('coreextra')
    expect(sandbox.events).toEqual(expect.arrayContaining(['entry', 'core', 'extra']))
    expect(sandbox.events.filter((event: string) => event === 'core')).toHaveLength(1)
  })

  it('is deterministic for reordered atom/map/module input and returns the exact chosen trial assets', async () => {
    const normal = await refined(policy)
    const fixture = serializationFixture()
    fixture.plan.rawAtoms.reverse()
    fixture.plan.chunks.reverse()
    fixture.plan.dependentEntriesByModule = new Map([...fixture.plan.dependentEntriesByModule].reverse())
    const chosen = await withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, emit))
    expect(chosen).toEqual(normal.assets)
  })

  it('preserves one identity remap across graph, plan entries/atoms/Maps, preModules and workers', () => {
    const fixture = serializationFixture(false, true)
    const cloned = cloneSerializationInputs(fixture.plan, fixture.context)
    for (const entry of cloned.plan.entryPoints) expect(entry.module).toBe(cloned.context.graph.dependencies.get(entry.module.path))
    for (const atom of cloned.plan.rawAtoms) for (const module of atom.modules) {
      expect(module).toBe(cloned.context.graph.dependencies.get(module.path))
      expect(cloned.plan.dependentEntriesByModule.has(module)).toBe(true)
    }
    expect(cloned.plan.workerEntries[0]).toBe(cloned.context.graph.dependencies.get(at('worker.js')))
    expect(cloned.plan.workerEntries[0]).not.toBe(fixture.plan.workerEntries[0])
    cloned.plan.workerEntries[0].output[0].data.code = 'changed trial'
    expect(fixture.plan.workerEntries[0].output[0].data.code).not.toBe('changed trial')
    expect(cloned.context.preModules[0]).not.toBe(fixture.context.preModules[0])
    fixture.plan.workerEntries[0].inverseDependencies.add('consumer')
    fixture.plan.workerEntries[0].inverseDependencies.add('consumer')
    const counts = cloneSerializationInputs(fixture.plan, fixture.context)
    expect(counts.plan.workerEntries[0].inverseDependencies.count('consumer')).toBe(2)
  })

  it('seals complete IDs after serialization, preserves allocator receiver/arguments, and rejects unknown paths without allocating', () => {
    const receiver = { calls: 0, createModuleId(this: { calls: number }, file: string, salt = 'web') { this.calls += 1; return `${file}:${salt}` } }
    const ctx = { options: receiver, serializerConfig: {} }
    const recorded = recordedSerialization(ctx)
    expect(recorded.context.options).not.toBe(receiver)
    expect(recorded.context.options.createModuleId('prelude', 'web')).toBe('prelude:web')
    expect(recorded.context.options.createModuleId('worker', 'web')).toBe('worker:web')
    expect(recorded.context.options.createModuleId('canonical')).toBe('canonical:web')
    recorded.seal()
    const trial = recorded.replayContext(ctx)
    expect(trial.options.createModuleId('worker', 'web')).toBe('worker:web')
    expect(() => trial.options.createModuleId('worker')).toThrow('Changed allocator context')
    expect(() => trial.options.createModuleId('worker', 'native')).toThrow('Changed allocator context')
    expect(trial.options.createModuleId('canonical')).toBe('canonical:web')
    expect(() => trial.options.createModuleId('unknown')).toThrow('Unrecorded module ID')
    expect(() => recorded.context.options.createModuleId('late', 'web')).toThrow('sealed')
    expect(receiver.calls).toBe(3)
    expect(receiver.createModuleId).toBe(ctx.options.createModuleId)
  })
})

describe('request pin of a route that delivers its lazy screen (#3370)', () => {
  const ROUTE = 'app/(tabs)/assistant.tsx'
  const SCREEN = 'components/screens/assistant/AssistantScreen.tsx'
  const PIN = '(tabs)/assistant.html'

  // The route chunk imports the screen lazily; the screen shares `cards.ts` with /search.
  function assistantFixture(withScreen: boolean) {
    // The home route is required by the module ID priorities of the real serializer.
    const routes = ['app/_layout.tsx', fixtureHome, ROUTE, 'app/(tabs)/search.tsx']
    const entries: [string, 'initial' | 'dynamic'][] = [
      ['entry.js', 'initial'], ...routes.map((route): [string, 'dynamic'] => [route, 'dynamic']),
      ...(withScreen ? [[SCREEN, 'dynamic'] as [string, 'dynamic']] : []),
    ]
    const search = entries.findIndex(([entry]) => entry === 'app/(tabs)/search.tsx')
    const atoms: [number[], string[]][] = entries.map(([entry], index): [number[], string[]] => [[index], [entry]])
    if (withScreen) {
      atoms[entries.length - 1][1].push('screen-only.ts')
      atoms.push([[search, entries.length - 1], ['cards.ts']])
    } else {
      atoms[search][1].push('cards.ts')
    }
    const raw = makePlan(entries, atoms)
    const modules = new Map(raw.rawAtoms.flatMap((atom) => [...atom.modules]).map((module) => {
      const file = path.relative(ROOT, module.path)
      let edges: [string, string | null][] = []
      if (file === 'entry.js') edges = entries.slice(1).map(([entry]) => [entry, 'async'])
      if (file === ROUTE && withScreen) edges = [[SCREEN, 'async']]
      if (file === SCREEN) edges = [['screen-only.ts', null], ['cards.ts', null]]
      if (file === 'app/(tabs)/search.tsx') edges = [['cards.ts', null]]
      return [file, serializedModule(file, 'e.value="module";', edges)] as const
    }))
    return { plan: mergeGranularChunkPlan(serializedPlan(raw, modules), { options: { projectRoot: ROOT } }), ...serializationContext(modules) }
  }
  const requests = async (withScreen: boolean) => {
    const fixture = assistantFixture(withScreen)
    return routeAssets((await emit(fixture.plan, fixture.context)).assets, ROUTE).length
  }
  const refine = (withScreen: boolean, policy: Policy) => {
    const fixture = assistantFixture(withScreen)
    return withPolicy(policy, () => refineGranularChunkPlan(fixture.plan, fixture.context, emit)) as Promise<ScriptAsset[]>
  }
  const policyOf = (without: number, variant?: number): Policy => ({
    htmlRoutes: true, maxRequests: 27, maxBrotliKB: 1000, tolerancePct: 0, maxBrotliBytesByRoute: {},
    maxRequestsByRoute: { [PIN]: without }, maxBrotliKBByRoute: { [PIN]: 900 },
    ...(variant == null ? {} : { routeVariants: { [PIN]: { whenEntry: SCREEN, whenHtml: 'data-testid="assistant-screen"', maxRequests: variant, maxBrotliKB: 950, maxExtraFiles: 0 } } }),
  })
  // What the planner reports when the planned chunks of the route are above the pin it priced them against.
  const overPin = async (withScreenInBuild: boolean, policy: Policy) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const assets = await refine(withScreenInBuild, policy)
      expect(assets).toEqual(expect.any(Array))
      const messages = warn.mock.calls.map(([message]) => String(message))
      expect(messages.every((message) => message.includes('eager request pins exceeded'))).toBe(true)
      return messages.map((message) => /assistant\.tsx \((\d+ > \d+)\)/.exec(message)?.[1] ?? message)
    } finally { warn.mockRestore() }
  }
  let without: number
  let withScreen: number
  beforeAll(async () => { without = await requests(false); withScreen = await requests(true) })

  it('the screen adds requests to its route: one pin cannot hold both builds', () => {
    expect(withScreen).toBeGreaterThan(without)
  })

  it('a build with the screen is priced by the variant pin: within it at the pinned count, over it one request above', async () => {
    expect(await overPin(true, policyOf(without, withScreen))).toEqual([])
    expect(await overPin(true, policyOf(without, withScreen - 1))).toEqual([`${withScreen} > ${withScreen - 1}`])
  })

  it('without a variant the build with the screen is priced by the pin of the build without it (config of b1e5eee1f)', async () => {
    expect(await overPin(true, policyOf(without))).toEqual([`${withScreen} > ${without}`])
  })

  it('a build without the screen keeps its own pin: the variant gives it no spare', async () => {
    expect(await overPin(false, policyOf(without, 27))).toEqual([])
    expect(await overPin(false, policyOf(without - 1, 27))).toEqual([`${without} > ${without - 1}`])
  })

  it('a malformed variant fails the export instead of leaving the route unpinned', async () => {
    const broken = { ...policyOf(without, withScreen), maxRequestsByRoute: {} }
    await expect(refine(true, broken)).rejects.toThrow('eager.routeVariants')
  })
})

describe('#5344 reviewed stable shared packing preference', () => {
  const roots = { projectRoot: ROOT, dependencyRoot: at('node_modules') }
  // The actual planner only activates hard request pins when the graph
  // represents a byte-pinned route. Model the production contract here.
  const policy = { htmlRoutes: true, maxRequests: 12, maxRequestsByRoute: { 'index.html': 5 },
    maxBrotliKB: 512, tolerancePct: 0, maxBrotliBytesByRoute: { 'index.html': 512 * 1024 } }
  function input(extra = false, change = false) {
    const plan = makePlan(
      [['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['lazy/a.ts', 'dynamic'],
        ['lazy/b.ts', 'dynamic'], ['lazy/c.ts', 'dynamic'], ['lazy/d.ts', 'dynamic']],
      [
        [[0], ['entry.js']], [[1], ['app/index.tsx']], [[2], ['lazy/a.ts']], [[3], ['lazy/b.ts']], [[4], ['lazy/c.ts']], [[5], ['lazy/d.ts']],
        [[2, 3], ['shared/a.ts']], [[2, 4], ['shared/b.ts']], ...(extra ? [[[2, 5], ['shared/c.ts']]] as [number[], string[]][] : []),
      ],
    )
    for (const atom of plan.rawAtoms) for (const module of atom.modules) {
      Object.assign(module, { dependencies: new Map() })
      const bytes = module.path === at('shared/a.ts') ? 4000 : module.path === at('shared/b.ts') ? (change ? 3001 : 3000) : 1000
      setFactory(plan, path.relative(ROOT, module.path), bytes)
    }
    return plan
  }
  function capture(plan: ReturnType<typeof mergeGranularChunkPlan>) {
    const { capturePackingGraph } = require('../../scripts/lib/granularPackingReference')
    const assets = plan.chunks.map((chunk: Atom, i: number) => ({
      filename: `fixture-${i}.js`, type: 'js', source: [...chunk.modules].map(module => module.output?.[0]?.data?.code).join(';'),
      metadata: { modulePaths: [...chunk.modules].map(module => module.path), entryChunks: undefined as Record<string, string[]> | undefined },
    }))
    const initial = plan.chunks.find((chunk: Atom) => names(chunk).includes('entry.js'))
    const carrier = assets[plan.chunks.indexOf(initial)]
    carrier.metadata.entryChunks = Object.fromEntries([...plan.requiredChunksByEntryPath].map(([entry, chunks]: [string, Atom[]]) => [entry, chunks.filter(chunk => chunk !== initial).map(chunk => assets[plan.chunks.indexOf(chunk)].filename)]))
    return capturePackingGraph(plan, roots, assets)
  }
  it('prefers a whole unchanged atom group over a cheaper unrelated merge only within existing limits', async () => {
    await withPolicy(policy, async () => {
      const previous = mergeGranularChunkPlan(input(), context, { routeForeignBudgetBytes: 4000 })
      expect(chunkOf(previous, 'shared/a.ts')).toBe(chunkOf(previous, 'shared/b.ts'))
      const graph = capture(previous)
      const normal = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000 })
      // B+C costs 4000 foreign factory bytes in total, versus A+C's 5000
      // and A+B's 7000. The cheaper normal winner leaves A alone.
      expect(chunkOf(normal, 'shared/b.ts')).toBe(chunkOf(normal, 'shared/c.ts'))
      expect(chunkOf(normal, 'shared/a.ts')).not.toBe(chunkOf(normal, 'shared/b.ts'))
      const replay = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph } })
      expect(chunkOf(replay, 'shared/a.ts')).toBe(chunkOf(replay, 'shared/b.ts'))
      expect(chunkOf(replay, 'shared/a.ts')).not.toBe(chunkOf(replay, 'shared/c.ts'))
      expect(replay.chunks).toHaveLength(normal.chunks.length)
      for (const [entry, required] of replay.requiredChunksByEntryPath) expect(required.length).toBeLessThanOrEqual(normal.requiredChunksByEntryPath.get(entry).length)
      const changed = input(true, true)
      expect(snapshotPlan(mergeGranularChunkPlan(changed, context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph } })))
        .toEqual(snapshotPlan(mergeGranularChunkPlan(changed, context, { routeForeignBudgetBytes: 4000 })))
      const tighter = input(true)
      expect(snapshotPlan(mergeGranularChunkPlan(tighter, context, { routeForeignBudgetBytes: 2000, stableReference: { roots, graph } })))
        .toEqual(snapshotPlan(mergeGranularChunkPlan(tighter, context, { routeForeignBudgetBytes: 2000 })))
      const tampered = { ...graph, groups: graph.groups.map((group: { id: string }) => ({ ...group, id: '0'.repeat(64) })) }
      expect(snapshotPlan(mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph: tampered } })))
        .toEqual(snapshotPlan(normal))
    })
  })
  it('accepts exact alias-normalized whole-atom identities only for late tiny matching', async () => {
    await withPolicy(policy, async () => {
      const fixture = () => {
        const plan = makePlan(
          [['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['app/index.web.tsx', 'dynamic'], ['lazy/a.ts', 'dynamic']],
          [[[0], ['entry.js']], [[1], ['app/index.tsx']], [[2], ['app/index.web.tsx']], [[3], ['lazy/a.ts']],
            [[1, 2, 3], ['shared/alias.ts']]],
        )
        for (const atom of plan.rawAtoms) for (const module of atom.modules) {
          Object.assign(module, { dependencies: new Map() })
          setFactory(plan, path.relative(ROOT, module.path), 3000)
        }
        return plan
      }
      const previous = mergeGranularChunkPlan(fixture(), context, { routeForeignBudgetBytes: 4000, stableReference: null })
      const graph = capture(previous)
      const matcher = require('../../scripts/lib/granularPackingReference')
      const next = fixture()
      const match = matcher.matchStablePackingGroups(next, roots, graph)
      const id = match.idFor(at('shared/alias.ts'))
      const group = match.tinyGroups.get(match.tinyById.get(id))
      expect(group.members.size).toBe(1)
      expect(group.requiredBy.length).toBe(3)
      expect(group.placement.length).toBe(2)
      expect(match.byId.has(id)).toBe(false)
      const replay = mergeGranularChunkPlan(next, context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph } })
      expect(snapshotPlan(replay)).toEqual(snapshotPlan(previous))
      const changed = fixture()
      setFactory(changed, 'shared/alias.ts', 3001)
      expect(matcher.matchStablePackingGroups(changed, roots, graph)?.tinyById.has(id) ?? false).toBe(false)
      const expanded = fixture()
      const atom = expanded.rawAtoms.find(atom => [...atom.modules].some(module => module.path === at('shared/alias.ts')))!
      const extra = mod('shared/new-member.ts')
      Object.assign(extra, { dependencies: new Map(), output: [{ type: 'js/module', data: { code: factory(100) } }] })
      atom.modules.add(extra)
      expanded.dependentEntriesByModule.set(extra, atom.ownerEntries)
      expect(matcher.matchStablePackingGroups(expanded, roots, graph)?.tinyById.has(id) ?? false).toBe(false)
    })
  })
  it('requires exact live target placement, complete membership and delivery closure, and forbids new factories', () => {
    const { stableTinyTargets, noNewDeliveredFactories } = require('../../scripts/lib/granularChunkMerge')
    const fixture = makePlan(
      [['entry.js', 'initial'], ['app/index.tsx', 'dynamic'], ['app/index.web.tsx', 'dynamic'],
        ['lazy/a.ts', 'dynamic'], ['lazy/b.ts', 'dynamic']],
      [[[0], ['entry.js']], [[1], ['app/index.tsx']], [[2], ['app/index.web.tsx']], [[3], ['lazy/a.ts']], [[4], ['lazy/b.ts']],
        [[1, 2, 3], ['shared/source.ts']], [[1, 2, 3, 4], ['shared/target.ts']]],
    )
    for (const atom of fixture.rawAtoms) for (const module of atom.modules) {
      Object.assign(module, { dependencies: new Map() })
      setFactory(fixture, path.relative(ROOT, module.path), module.path.endsWith('source.ts') ? 100 : 3000)
    }
    const source = { ownerEntries: 0b01100n, modules: fixture.rawAtoms[5].modules }
    const target = { ownerEntries: 0b11100n, modules: fixture.rawAtoms[6].modules }
    const chunks = [...fixture.rawAtoms.slice(0, 5), source, target]
    const merged = { ownerEntries: target.ownerEntries, modules: new Set([...target.modules, ...source.modules]) }
    const priorChunks = [...chunks.slice(0, 5), merged]
    const required = (all: Atom[]) => new Map(fixture.entryPoints.map(({ module }, i) => [
      module.path, all.filter(chunk => [...chunk.modules].some(member => (fixture.dependentEntriesByModule.get(member) & (1n << BigInt(i))) !== 0n)),
    ]))
    const graph = capture({ ...fixture, chunks: priorChunks, requiredChunksByEntryPath: required(priorChunks) })
    const match = require('../../scripts/lib/granularPackingReference').matchStablePackingGroups(fixture, roots, graph)
    const sourceInfo = { chunk: source, bytes: 100, consumers: 0b01110n }
    const targetInfo = { chunk: target, bytes: 3000, consumers: 0b11110n }
    const groups = [sourceInfo, targetInfo]
    const replay = { match, plan: fixture }
    expect(stableTinyTargets(groups, chunks, replay).get(sourceInfo)).toBe(targetInfo)
    expect(stableTinyTargets([sourceInfo], chunks, replay).size).toBe(0)
    expect(stableTinyTargets(groups, chunks, { ...replay, plan: { ...fixture,
      routeLazyScreens: [[at('entry.js'), at('lazy/b.ts')]],
    } }).size).toBe(0)
    expect(stableTinyTargets([{ ...sourceInfo, bytes: 2049 }, targetInfo], chunks, replay).size).toBe(0)
    const baseline = { requiredChunksByEntryPath: required(chunks) }
    const proposed = { requiredChunksByEntryPath: required(priorChunks) }
    expect(noNewDeliveredFactories(baseline, proposed)).toBe(false)
    // If the exact source factory was already delivered to every live target
    // consumer (e.g. promoted by another existing chunk), no new factory is added.
    baseline.requiredChunksByEntryPath.get(at('lazy/b.ts'))!.push(source)
    expect(noNewDeliveredFactories(baseline, proposed)).toBe(true)
  })
  // The competing carrier is deliberately smaller in consumer-set size.
  // Both carriers are lazy-only, so the exact zero route/lazy foreign budget
  // leaves them separate through normal packing. The existing final tiny pass
  // chooses the competitor when present (one extra entry vs two).
  const tinyLinks: [string, string][] = [['lazy/d.ts', 'lazy/c.ts'], ['lazy/e.ts', 'lazy/c.ts']]
  const tinyOptions = { routeForeignBudgetBytes: 0, routeLazyScreens: tinyLinks, stableReference: null }
  function tinyInput(competitor: boolean) {
    const entries: [string, 'initial' | 'dynamic'][] = [
      ['entry.js', 'initial'], ['app/index.tsx', 'dynamic'],
      ['lazy/a.ts', 'dynamic'], ['lazy/b.ts', 'dynamic'], ['lazy/c.ts', 'dynamic'],
      ['lazy/d.ts', 'dynamic'], ['lazy/e.ts', 'dynamic'],
    ]
    const atoms: [number[], string[]][] = entries.map(([file], index) => [[index], [file]])
    atoms.push([[2, 3], ['shared/tiny.ts']], [[2, 3, 4, 5], ['shared/prior-target.ts']])
    if (competitor) atoms.push([[2, 3, 4], ['shared/competitor.ts']])
    const plan = makePlan(entries, atoms)
    for (const atom of plan.rawAtoms) for (const module of atom.modules) {
      Object.assign(module, { dependencies: new Map() })
      const bytes = module.path.endsWith('/tiny.ts') ? 100 : module.path.endsWith('/prior-target.ts') ? 3500 : 3000
      setFactory(plan, path.relative(ROOT, module.path), bytes)
    }
    return plan
  }
  function deliveredByEntry(plan: { requiredChunksByEntryPath: Map<string, Atom[]> }) {
    return Object.fromEntries([...plan.requiredChunksByEntryPath].map(([entry, chunks]) =>
      [entry, [...new Set(chunks.flatMap(names))].sort()]))
  }
  it('elects the exact prior tiny carrier end to end without adding a factory or request', async () => {
    await withPolicy(policy, async () => {
      const prior = mergeGranularChunkPlan(tinyInput(false), context, tinyOptions)
      expect(chunkOf(prior, 'shared/tiny.ts')).toBe(chunkOf(prior, 'shared/prior-target.ts'))
      const graph = capture(prior)
      const normal = mergeGranularChunkPlan(tinyInput(true), context, tinyOptions)
      expect(chunkOf(normal, 'shared/tiny.ts')).toBe(chunkOf(normal, 'shared/competitor.ts'))
      expect(chunkOf(normal, 'shared/tiny.ts')).not.toBe(chunkOf(normal, 'shared/prior-target.ts'))
      const log = jest.spyOn(console, 'info').mockImplementation(() => {})
      try {
        const selected = mergeGranularChunkPlan(tinyInput(true), context, { ...tinyOptions, stableReference: { roots, graph } })
        expect(chunkOf(selected, 'shared/tiny.ts')).toBe(chunkOf(selected, 'shared/prior-target.ts'))
        expect(chunkOf(selected, 'shared/tiny.ts')).not.toBe(chunkOf(selected, 'shared/competitor.ts'))
        expect(chunkOf(selected, 'shared/prior-target.ts')?.ownerEntries).toBe(chunkOf(prior, 'shared/prior-target.ts')?.ownerEntries)
        expect(log.mock.calls.some(call => String(call[0]).includes('stable packing'))).toBe(true)
        expect(selected.chunks.length).toBeLessThanOrEqual(normal.chunks.length)
        expect(deliveredByEntry(selected)).toEqual(deliveredByEntry(normal))
        for (const [entry, required] of selected.requiredChunksByEntryPath) {
          expect(required.length).toBeLessThanOrEqual(normal.requiredChunksByEntryPath.get(entry).length)
        }
        // Capture authentic selected planner requests from the same route
        // coverage inputs used by the guard, not an estimated HTML count.
        const { selectedPlannerRouteRows } = require('../../scripts/lib/granularChunkMerge')
        const before = selectedPlannerRouteRows(normal, ROOT, roots.dependencyRoot)
        const after = selectedPlannerRouteRows(selected, ROOT, roots.dependencyRoot)
        expect(after).toEqual(before)
        expect(after).toHaveLength(1)
        expect(after[0].planner_requests).toBeLessThanOrEqual(after[0].hard_pin)
        // The isolated app route receives only its own entry, not tiny factories.
        expect(deliveredByEntry(selected)[at('app/index.tsx')]).toEqual(['app/index.tsx'])
      } finally { log.mockRestore() }
    })
  })

  it('retains the ordinary tiny plan when exact reference would deliver a new factory or breach a hard request pin', async () => {
    let graph: any
    await withPolicy(policy, async () => {
      graph = capture(mergeGranularChunkPlan(tinyInput(false), context, tinyOptions))
      // Removing d→c changes only actual current delivery of the competitor.
      // Prior target still includes d directly, and the same exact prior
      // membership+signature seed remains eligible; transferring tiny now
      // would introduce its factory to d, so the full candidate must lose.
      const options = { ...tinyOptions, routeLazyScreens: [['lazy/e.ts', 'lazy/c.ts']] as [string, string][] }
      const ordinary = mergeGranularChunkPlan(tinyInput(true), context, options)
      expect(deliveredByEntry(ordinary)[at('lazy/d.ts')]).not.toContain('shared/tiny.ts')
      const attempted = mergeGranularChunkPlan(tinyInput(true), context, { ...options, stableReference: { roots, graph } })
      expect(snapshotPlan(attempted)).toEqual(snapshotPlan(ordinary))
    })
    await withPolicy({ ...policy, maxRequestsByRoute: { 'index.html': 2 } }, async () => {
      const ordinary = mergeGranularChunkPlan(tinyInput(true), context, tinyOptions)
      const { selectedPlannerRouteRows } = require('../../scripts/lib/granularChunkMerge')
      expect(selectedPlannerRouteRows(ordinary, ROOT, roots.dependencyRoot)[0].planner_requests).toBeGreaterThan(2)
      const attempted = mergeGranularChunkPlan(tinyInput(true), context, { ...tinyOptions, stableReference: { roots, graph } })
      expect(snapshotPlan(attempted)).toEqual(snapshotPlan(ordinary))
    })
  })
  it('selects the same reviewed plan through the canonical loader without an injected reference', async () => {
    await withPolicy(policy, async () => {
      const previous = mergeGranularChunkPlan(input(), context, { routeForeignBudgetBytes: 4000, stableReference: undefined })
      const graph = capture(previous)
      const loader = require('../../scripts/lib/granularPackingReplayReceipt')
      const load = jest.spyOn(loader, 'loadStablePackingReplay').mockReturnValue({ roots, graph })
      try {
        const automatic = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000 })
        const explicit = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph } })
        expect(snapshotPlan(automatic)).toEqual(snapshotPlan(explicit))
        expect(chunkOf(automatic, 'shared/a.ts')).toBe(chunkOf(automatic, 'shared/b.ts'))
        expect(load).toHaveBeenCalledTimes(1)
        expect(load).toHaveBeenCalledWith(ROOT)
        load.mockImplementationOnce(() => { throw new Error('Required stable numeric reference unavailable') })
        expect(() => mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000 }))
          .toThrow('Required stable numeric reference unavailable')
      } finally { load.mockRestore() }
    })
  })

  it('never replaces an impossible hard-pin plan with a preference that still breaches it', async () => {
    const graph = await withPolicy(policy, async () => capture(
      mergeGranularChunkPlan(input(), context, { routeForeignBudgetBytes: 4000 })))
    // The isolated app index route requires the initial runtime and its own
    // facade; a one-request hard limit cannot be rescued by merging lazy atoms.
    const impossible = { ...policy, maxRequestsByRoute: { 'index.html': 1 } }
    await withPolicy(impossible, async () => {
      const ordinary = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000 })
      const attempted = mergeGranularChunkPlan(input(true), context, { routeForeignBudgetBytes: 4000, stableReference: { roots, graph } })
      expect(snapshotPlan(attempted)).toEqual(snapshotPlan(ordinary))
    })
  })

})

describe('verified sibling migration freezes planner budget, not the guard budget', () => {
  const { makeTempDir, removeDir, runIsolatedCli }=require('./cli-test-utils')
  const crypto=require('node:crypto')
  const { readPlannerBundleBudget }=require('../../scripts/lib/granularChunkMerge')
  const migration=require('../../scripts/lib/reviewedPerformanceBudgetMigration')
  const policy=require('../../scripts/lib/granularNumericReleasePolicy')
  const hash=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex')
  const old=Buffer.from(JSON.stringify({eager:{maxRequests:29,maxBrotliKB:690}}))
  const next=Buffer.from(JSON.stringify({eager:{maxRequests:32,maxBrotliKB:715.3}}))
  const config='config/bundle-budget.json', receipt='config/reviewed-performance-budget-migration.json'
  let root:string
  let base:string
  let git:(...args:string[])=>string
  let previousRunId:string|undefined
  beforeEach(()=>{
    previousRunId=process.env.BUNDLE_BUDGET_RUN_ID
    process.env.BUNDLE_BUDGET_RUN_ID='a'.repeat(32)
    root=makeTempDir('planner-reviewed-budget-')
    // macOS /var is a symlink; the production regular-file policy deliberately
    // compares canonical paths, so the fixture uses the real directory too.
    root=fs.realpathSync(root)
    const gitEnv={GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_SYSTEM:'/dev/null',GIT_AUTHOR_NAME:'planner fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'planner fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}
    git=(...args:string[])=>{const result=runIsolatedCli('git',args,root,gitEnv);if(result.status!==0)throw new Error(result.stderr);return result.stdout.trim()}
    git('init','-q');fs.mkdirSync(path.join(root,'config'));fs.writeFileSync(path.join(root,config),old)
    git('add','.');git('commit','-qm','ordinary fixture');base=git('rev-parse','HEAD')
  })
  afterEach(()=>{
    jest.restoreAllMocks()
    if(previousRunId===undefined)delete process.env.BUNDLE_BUDGET_RUN_ID
    else process.env.BUNDLE_BUDGET_RUN_ID=previousRunId
    removeDir(root)
  })
  function activate(){
    const body=Buffer.from(JSON.stringify({base_sha:base}))
    fs.writeFileSync(path.join(root,receipt),body);fs.writeFileSync(path.join(root,config),next)
    git('add','.');git('commit','-qm','migration fixture')
    const checkPolicy=jest.spyOn(policy,'readStableNumericPolicy').mockImplementation(()=>{
      if(git('status','--porcelain'))throw new Error('dirty source rejected')
      return {mode:'stable'}
    })
    const verify=jest.spyOn(migration,'readReviewedMigration').mockReturnValue({sha256:hash(body),oldFingerprint:hash(old),newFingerprint:hash(next)})
    return {body,verify,checkPolicy}
  }
  const pin='config/reviewed-planner-budget-reference.json'
  const replay=require('../../scripts/lib/granularPackingReplayReceipt')
  function activateHistoricalPin(){
    const {body,verify,checkPolicy}=activate()
    const historical=JSON.parse(body.toString())
    // The historical receipt's metadata and producer objective are exact
    // tracked bytes; the separate migration verifier checks actual archives.
    historical.old_budget_sha256=hash(old);historical.new_budget_sha256=hash(next)
    const historicalBytes=Buffer.from(JSON.stringify(historical))
    fs.writeFileSync(path.join(root,receipt),historicalBytes)
    git('add','.');git('commit','-qm','historical accepted migration')
    const accepted=git('rev-parse','HEAD')
    verify.mockReturnValue({sha256:hash(historicalBytes),oldFingerprint:hash(old),newFingerprint:hash(next)})
    const selected=jest.spyOn(replay,'loadStableNumericReplay').mockReturnValue({acceptedReleaseShas:[accepted]})
    const descriptor={schema:'reviewed-producer-planner-budget-reference-v1',accepted_source_sha:accepted,migration_sha256:hash(historicalBytes),
      planner_budget_sha256:hash(old),accepted_budget_sha256:hash(next)}
    fs.unlinkSync(path.join(root,receipt))
    fs.writeFileSync(path.join(root,pin),JSON.stringify(descriptor))
    git('add','.');git('commit','-qm','ordinary historical planner preference')
    return {selected,accepted,verify,checkPolicy,descriptor}
  }
  it('pins historical accepted producer objective only; actual budget remains new and cache rechecks clean source',()=>{
    const {selected,accepted,verify,checkPolicy}=activateHistoricalPin()
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(selected).toHaveBeenCalledTimes(1)
    expect(verify).toHaveBeenCalledWith(root,accepted)
    expect(checkPolicy).toHaveBeenCalledTimes(2)
    expect(fs.readFileSync(path.join(root,config))).toEqual(next)
    fs.writeFileSync(path.join(root,'unrelated.txt'),'dirty after cached proof')
    expect(()=>readPlannerBundleBudget(root)).toThrow('dirty source rejected')
    fs.unlinkSync(path.join(root,'unrelated.txt'))
    delete process.env.BUNDLE_BUDGET_RUN_ID
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(next.toString()))
  })
  it('rejects historical Git ancestors that were not accepted and unsupported proof',()=>{
    const {selected,accepted,verify}=activateHistoricalPin()
    selected.mockReturnValue({acceptedReleaseShas:[base]})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    selected.mockReturnValue({acceptedReleaseShas:[accepted]})
    verify.mockImplementation(()=>{throw new Error('archive proof rejected')})
    expect(()=>readPlannerBundleBudget(root)).toThrow('archive proof rejected')
  })
  it('only admits a paired growth-only renewal when the current verified lineage proves its exact digest',()=>{
    const {selected,accepted}=activateHistoricalPin()
    const active=Buffer.from(JSON.stringify({schema:migration.RENEWAL_SCHEMA}))
    fs.writeFileSync(path.join(root,receipt),active)
    git('add','.');git('commit','-qm','growth-only renewal fixture')
    selected.mockReturnValue({acceptedReleaseShas:[accepted]})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    selected.mockReturnValue({acceptedReleaseShas:[accepted],verifiedGrowthOnlyMigrationSha256:hash(active)})
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(fs.readFileSync(path.join(root,config))).toEqual(next)
    fs.unlinkSync(path.join(root,receipt))
    fs.symlinkSync(config,path.join(root,receipt))
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
  it('keeps the original producer pins for an authenticated successive hard migration',()=>{
    const {selected,accepted}=activateHistoricalPin()
    const newer=Buffer.from(JSON.stringify({eager:{maxRequests:34,maxBrotliKB:720}}))
    const active=Buffer.from(JSON.stringify({schema:'reviewed-performance-budget-migration-v1',old_budget_sha256:hash(next),new_budget_sha256:hash(newer)}))
    fs.writeFileSync(path.join(root,receipt),active)
    fs.writeFileSync(path.join(root,config),newer)
    git('add','.');git('commit','-qm','successive hard guard fixture')
    selected.mockReturnValue({acceptedReleaseShas:[accepted]})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    selected.mockReturnValue({acceptedReleaseShas:[accepted],verifiedPerformanceMigrationSha256:hash(active)})
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(fs.readFileSync(path.join(root,config))).toEqual(newer)
    const forged=Buffer.from(JSON.stringify({...JSON.parse(active.toString()),old_budget_sha256:hash(old)}))
    fs.writeFileSync(path.join(root,receipt),forged)
    git('add','.');git('commit','-qm','forged prior cap fixture')
    selected.mockReturnValue({acceptedReleaseShas:[accepted],verifiedPerformanceMigrationSha256:hash(forged)})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
  it('retains the original objective after publication using an accepted successor guard reference',()=>{
    const {selected,accepted,verify,descriptor}=activateHistoricalPin()
    const newer=Buffer.from(JSON.stringify({eager:{maxRequests:34,maxBrotliKB:720}}))
    const active=Buffer.from(JSON.stringify({schema:'reviewed-performance-budget-migration-v1',old_budget_sha256:hash(next),new_budget_sha256:hash(newer)}))
    fs.writeFileSync(path.join(root,receipt),active)
    fs.writeFileSync(path.join(root,config),newer)
    git('add','.');git('commit','-qm','successive accepted guard fixture')
    const guard=git('rev-parse','HEAD')
    const historic=verify.getMockImplementation()!
    verify.mockImplementation((r:string,s:string)=>s===guard
      ? {sha256:hash(active),oldFingerprint:hash(next),newFingerprint:hash(newer)}
      : historic(r,s))
    const successor={...descriptor,schema:'reviewed-producer-planner-budget-reference-v2',
      guard_source_sha:guard,guard_migration_sha256:hash(active),accepted_budget_sha256:hash(newer)}
    fs.unlinkSync(path.join(root,receipt))
    fs.writeFileSync(path.join(root,pin),JSON.stringify(successor))
    git('add','.');git('commit','-qm','retained producer and accepted guard fixture')
    selected.mockReturnValue({acceptedReleaseShas:[accepted]})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    selected.mockReturnValue({acceptedReleaseShas:[accepted,guard]})
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(fs.readFileSync(path.join(root,config))).toEqual(newer)
    expect(verify).toHaveBeenCalledWith(root,guard)
    const invalid={...successor,guard_migration_sha256:'f'.repeat(64)}
    fs.writeFileSync(path.join(root,pin),JSON.stringify(invalid))
    git('add','.');git('commit','-qm','wrong accepted guard receipt')
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
  it('fails closed on forged descriptor, changed hard guard bytes, active migration or symlink',()=>{
    const {descriptor}=activateHistoricalPin()
    const save=(value:object)=>{
      fs.writeFileSync(path.join(root,pin),JSON.stringify(value))
      git('add','.');git('commit','-qm','changed descriptor fixture')
    }
    save({...descriptor,migration_sha256:'f'.repeat(64)})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    save({...descriptor,planner_budget_sha256:hash(next)})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    save(descriptor)
    fs.writeFileSync(path.join(root,config),old)
    git('add','.');git('commit','-qm','changed hard guard budget')
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    fs.writeFileSync(path.join(root,receipt),'active')
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    fs.unlinkSync(path.join(root,receipt))
    fs.unlinkSync(path.join(root,pin))
    fs.symlinkSync(config,path.join(root,pin))
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
  it('ordinary stays current, verified migration uses old planner inputs and leaves actual new guard bytes intact',()=>{
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    const {verify,checkPolicy}=activate()
    const selected=readPlannerBundleBudget(root)
    expect(selected).toEqual(JSON.parse(old.toString()))
    selected.eager.maxRequests=999
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(old.toString()))
    expect(verify).toHaveBeenCalledTimes(1)
    expect(checkPolicy).toHaveBeenCalledTimes(2)
    fs.writeFileSync(path.join(root,'unrelated.txt'),'dirty after cache')
    expect(()=>readPlannerBundleBudget(root)).toThrow('dirty source rejected')
    fs.unlinkSync(path.join(root,'unrelated.txt'))
    expect(fs.readFileSync(path.join(root,config))).toEqual(next)
    fs.writeFileSync(path.join(root,config),old)
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
  it('dev/native clone with tracked receipt still plans with current config without historical archives',()=>{
    const {verify,checkPolicy}=activate()
    verify.mockImplementation(()=>{throw new Error('archive absent')})
    delete process.env.BUNDLE_BUDGET_RUN_ID
    fs.writeFileSync(path.join(root,'unrelated.txt'),'ordinary dirty dev')
    expect(readPlannerBundleBudget(root)).toEqual(JSON.parse(next.toString()))
    expect(verify).not.toHaveBeenCalled()
    expect(checkPolicy).not.toHaveBeenCalled()
  })
  it('does not silently use altered, missing, untracked or invalid receipt as a budget override',()=>{
    fs.writeFileSync(path.join(root,receipt),'untracked')
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    fs.unlinkSync(path.join(root,receipt))
    const {body,verify}=activate()
    verify.mockImplementation(()=>{throw new Error('archive proof rejected')})
    expect(()=>readPlannerBundleBudget(root)).toThrow('archive proof rejected')
    fs.writeFileSync(path.join(root,receipt),'changed')
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    fs.unlinkSync(path.join(root,receipt))
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    fs.writeFileSync(path.join(root,receipt),body)
    verify.mockReturnValue(null)
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
    verify.mockReturnValue({sha256:hash(body),oldFingerprint:hash(next),newFingerprint:hash(next)})
    expect(()=>readPlannerBundleBudget(root)).toThrow('Unverified reviewed planner budget')
  })
})
