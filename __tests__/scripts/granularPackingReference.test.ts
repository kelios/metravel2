/** @jest-environment node */
const { capturePackingGraph } = require('../../scripts/lib/granularPackingReference')
const path = require('node:path')

function makeGraph(root: string, reordered = false, change = '') {
  const mod = (filename: string, code: string) => ({
    path: path.join(root, filename), dependencies: new Map(), output: [{ type: 'js/module', data: { code } }],
  })
  const a = mod('app/a.ts', 'factoryA'), b = mod('app/b.ts', 'factoryB')
  const initial = mod('index.js', 'initialFactory')
  const shared = mod('components/shared.ts', `private fixture body${change}`)
  const vendor = mod('node_modules/vendor/index.js', 'factoryVendor')
  shared.dependencies.set('1', { absolutePath: vendor.path, data: { data: { key: '1', asyncType: null, isESMImport: true } } })
  const aa = { ownerEntries: reordered ? 2n : 1n, modules: new Set([a]) }
  const bb = { ownerEntries: reordered ? 1n : 2n, modules: new Set([b]) }
  const ss = { ownerEntries: 3n, modules: new Set(reordered ? [vendor, shared] : [shared, vendor]) }
  const initialRaw = { ownerEntries: 7n, modules: new Set([initial]) }
  const initialChunk = { ownerEntries: 4n, modules: new Set([initial]) }
  const rawAtoms = reordered ? [ss, bb, aa, initialRaw] : [aa, bb, ss, initialRaw]
  const atoms = reordered ? [ss, bb, aa, initialChunk] : [aa, bb, ss, initialChunk]
  const entries = reordered ? [b, a, initial] : [a, b, initial]
  const plan = {
    entryPoints: entries.map(module => ({ module, kind: module === initial ? 'initial' : 'dynamic' })), rawAtoms, chunks: atoms,
    dependentEntriesByModule: new Map(rawAtoms.flatMap(atom => [...atom.modules].map(module => [module, atom.ownerEntries]))),
    requiredChunksByEntryPath: new Map([[a.path, [aa, ss, initialChunk]], [b.path, [bb, ss, initialChunk]], [initial.path, [initialChunk]]]),
  }
  const assets = atoms.map((atom, index) => ({ filename: `fixture-${index}.js`, type: 'js', metadata: { modulePaths: [...atom.modules].map(module => module.path), entryChunks: undefined as Record<string, string[]> | undefined }, source: [...atom.modules].map(module => module.output[0].data.code).sort().join(';') }))
  const carrier = assets[atoms.indexOf(initialChunk)]
  carrier.metadata.entryChunks = Object.fromEntries([...plan.requiredChunksByEntryPath].map(([entry, chunks]) => [entry, chunks.filter(chunk => chunk !== initialChunk).map(chunk => assets[atoms.indexOf(chunk)].filename)]))
  return { plan, assets, carrier, roots: { projectRoot: root, dependencyRoot: path.join(root, 'node_modules') } }
}

describe('granular packing reference capture', () => {
  it('uses portable opaque identities and stable metadata independent of entry bit and module iteration order', () => {
    const a = makeGraph('/fixture/clone-a'), b = makeGraph('/other/clone-b', true)
    const graph = capturePackingGraph(a.plan, a.roots, a.assets)
    expect(graph).toEqual(capturePackingGraph(b.plan, b.roots, b.assets))
    expect(graph.groups).toHaveLength(4)
    expect(graph.modules).toHaveLength(5)
    const json = JSON.stringify(graph)
    expect(json).not.toContain('/fixture')
    expect(json).not.toContain('private fixture body')
    expect(json).not.toContain('components/shared.ts')
  })
  it('invalidates an atom with a real factory change, not the unrelated atoms', () => {
    const a = makeGraph('/fixture/root'), b = makeGraph('/fixture/root', false, ' updated')
    const old = capturePackingGraph(a.plan, a.roots, a.assets)
    const next = capturePackingGraph(b.plan, b.roots, b.assets)
    expect(old.atoms.filter((atom: { id: string }) => next.atoms.some((other: { id: string }) => atom.id === other.id))).toHaveLength(3)
  })
  it('rejects emitted membership mismatch, duplicate partition and unclassified module roots', () => {
    const a = makeGraph('/fixture/root')
    a.assets[0].metadata.modulePaths = []
    expect(() => capturePackingGraph(a.plan, a.roots, a.assets)).toThrow('serialized group count differs')
    const b = makeGraph('/fixture/root')
    const atom = b.plan.rawAtoms[0]
    const module = [...atom.modules][0]
    module.path = '/external/private.ts'
    expect(() => capturePackingGraph(b.plan, b.roots, b.assets)).toThrow('outside declared roots')
  })
  it('rejects mixed known/unknown emitted members and an extra serialized entry key', () => {
    const mixed = makeGraph('/fixture/root')
    mixed.assets[0].metadata.modulePaths.push('/fixture/root/unknown-factory.js')
    expect(() => capturePackingGraph(mixed.plan, mixed.roots, mixed.assets)).toThrow('mixed planned and unknown serialized modules')
    const extra = makeGraph('/fixture/root')
    extra.carrier.metadata.entryChunks!['/fixture/root/unknown-entry.ts'] = [extra.assets[0].filename]
    expect(() => capturePackingGraph(extra.plan, extra.roots, extra.assets)).toThrow('serialized entry mapping key set differs')
  })
  it('hashes only known compiler virtual IDs and excludes them from replay seeds', () => {
    const withVirtualModule = (fixture: ReturnType<typeof makeGraph>, identity: string) => {
      const module = fixture.plan.rawAtoms.flatMap(atom => [...atom.modules]).find(mod => mod.path.endsWith('vendor/index.js'))!
      const previousPath = module.path
      module.path = identity
      for (const atom of fixture.plan.rawAtoms) for (const source of atom.modules) {
        for (const edge of source.dependencies.values()) if (edge.absolutePath === previousPath) edge.absolutePath = identity
      }
      for (const asset of fixture.assets) asset.metadata.modulePaths = asset.metadata.modulePaths.map(file => file === previousPath ? identity : file)
      return fixture
    }
    const virtual = '\0shim:react-native-web/dist/exports/BackHandler/index.js'
    const a = withVirtualModule(makeGraph('/fixture/a'), virtual), b = withVirtualModule(makeGraph('/fixture/b', true), virtual)
    const captured = capturePackingGraph(a.plan, a.roots, a.assets)
    expect(captured).toEqual(capturePackingGraph(b.plan, b.roots, b.assets))
    // Initial and both dynamic entries are not seedable; the fourth is virtual.
    expect(captured.modules.filter((row: { seedable: boolean }) => !row.seedable)).toHaveLength(4)
    expect(JSON.stringify(captured)).not.toContain('BackHandler')
    for (const value of ['\0weak:123', '\0node:fs', '\0shim:../../private', '\0shim:unknown.js']) {
      const invalid = withVirtualModule(makeGraph('/fixture/root'), value)
      expect(() => capturePackingGraph(invalid.plan, invalid.roots, invalid.assets)).toThrow('unknown virtual module identity')
    }
    const relative = withVirtualModule(makeGraph('/fixture/root'), '__arbitrary__')
    expect(() => capturePackingGraph(relative.plan, relative.roots, relative.assets)).toThrow('relative module path')
    const embedded = withVirtualModule(makeGraph('/fixture/root'), '/fixture/root/embedded\0nul.js')
    expect(() => capturePackingGraph(embedded.plan, embedded.roots, embedded.assets)).toThrow('embedded null in module path')
  })
  it('allows unknown-only assets outside the application mapping but rejects references to them', () => {
    const a = makeGraph('/fixture/root')
    const before = capturePackingGraph(a.plan, a.roots, a.assets)
    const runtime = { filename: 'runtime.js', type: 'js', metadata: { modulePaths: ['/fixture/root/unknown-runtime.js'], entryChunks: undefined }, source: 'runtime only' }
    a.assets.push(runtime)
    expect(capturePackingGraph(a.plan, a.roots, a.assets)).toEqual(before)
    a.carrier.metadata.entryChunks![a.plan.entryPoints[0].module.path].push(runtime.filename)
    expect(() => capturePackingGraph(a.plan, a.roots, a.assets)).toThrow('serialized entry requirement differs')
  })
  it('proves the initial carrier exclusion and rejects spurious initial or displaced carrier files', () => {
    const a = makeGraph('/fixture/root')
    const graph = capturePackingGraph(a.plan, a.roots, a.assets)
    const initial = graph.entries.find((entry: { kind: string }) => entry.kind === 'initial')!
    const main = graph.groups.find((group: { placement: string[] }) => group.placement.includes(initial.id))!
    expect(main.requiredBy).toHaveLength(3)
    a.carrier.metadata.entryChunks![a.plan.entryPoints[0].module.path].push(a.carrier.filename)
    expect(() => capturePackingGraph(a.plan, a.roots, a.assets)).toThrow('serialized delivery differs')
    a.carrier.metadata.entryChunks![a.plan.entryPoints[0].module.path].pop()
    a.assets[0].metadata.entryChunks = a.carrier.metadata.entryChunks
    a.carrier.metadata.entryChunks = undefined
    expect(() => capturePackingGraph(a.plan, a.roots, a.assets)).toThrow('serialized initial carrier differs')
  })
  it('distinguishes placement and elected requiring entries even if they differ', () => {
    const a = makeGraph('/fixture/root')
    const [first, second, shared, initial] = a.plan.chunks
    const entry = a.plan.entryPoints[1].module.path
    a.plan.requiredChunksByEntryPath.set(entry, [second, shared, first, initial])
    a.carrier.metadata.entryChunks![entry].push(a.assets[0].filename)
    const graph = capturePackingGraph(a.plan, a.roots, a.assets)
    expect(graph.groups.some((group: { placement: string[], requiredBy: string[] }) => group.placement.length === 1 && group.requiredBy.length === 2)).toBe(true)
  })
})
