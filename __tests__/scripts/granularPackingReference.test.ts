/** @jest-environment node */
const { capturePackingGraph } = require('../../scripts/lib/granularPackingReference')
const path = require('node:path')

function makeGraph(root: string, reordered = false, change = '') {
  const mod = (filename: string, code: string) => ({
    path: path.join(root, filename), dependencies: new Map(), output: [{ type: 'js/module', data: { code } }],
  })
  const a = mod('app/a.ts', 'factoryA'), b = mod('app/b.ts', 'factoryB')
  const shared = mod('components/shared.ts', `private fixture body${change}`)
  const vendor = mod('node_modules/vendor/index.js', 'factoryVendor')
  shared.dependencies.set('1', { absolutePath: vendor.path, data: { data: { key: '1', asyncType: null, isESMImport: true } } })
  const aa = { ownerEntries: reordered ? 2n : 1n, modules: new Set([a]) }
  const bb = { ownerEntries: reordered ? 1n : 2n, modules: new Set([b]) }
  const ss = { ownerEntries: 3n, modules: new Set(reordered ? [vendor, shared] : [shared, vendor]) }
  const atoms = reordered ? [ss, bb, aa] : [aa, bb, ss]
  const entries = reordered ? [b, a] : [a, b]
  const plan = {
    entryPoints: entries.map(module => ({ module, kind: 'dynamic' })), rawAtoms: atoms, chunks: atoms,
    dependentEntriesByModule: new Map(atoms.flatMap(atom => [...atom.modules].map(module => [module, atom.ownerEntries]))),
    requiredChunksByEntryPath: new Map([[a.path, [aa, ss]], [b.path, [bb, ss]]]),
  }
  const assets = atoms.map((atom, index) => ({ filename: `fixture-${index}.js`, type: 'js', metadata: { modulePaths: [...atom.modules].map(module => module.path), entryChunks: undefined as Record<string, string[]> | undefined }, source: [...atom.modules].map(module => module.output[0].data.code).sort().join(';') }))
  assets[0].metadata.entryChunks = Object.fromEntries([...plan.requiredChunksByEntryPath].map(([entry, chunks]) => [entry, chunks.map(chunk => assets[atoms.indexOf(chunk)].filename)]))
  return { plan, assets, roots: { projectRoot: root, dependencyRoot: path.join(root, 'node_modules') } }
}

describe('granular packing reference capture', () => {
  it('uses portable opaque identities and stable metadata independent of entry bit and module iteration order', () => {
    const a = makeGraph('/fixture/clone-a'), b = makeGraph('/other/clone-b', true)
    const graph = capturePackingGraph(a.plan, a.roots, a.assets)
    expect(graph).toEqual(capturePackingGraph(b.plan, b.roots, b.assets))
    expect(graph.groups).toHaveLength(3)
    expect(graph.modules).toHaveLength(4)
    const json = JSON.stringify(graph)
    expect(json).not.toContain('/fixture')
    expect(json).not.toContain('private fixture body')
    expect(json).not.toContain('components/shared.ts')
  })
  it('invalidates an atom with a real factory change, not the unrelated atoms', () => {
    const a = makeGraph('/fixture/root'), b = makeGraph('/fixture/root', false, ' updated')
    const old = capturePackingGraph(a.plan, a.roots, a.assets)
    const next = capturePackingGraph(b.plan, b.roots, b.assets)
    expect(old.atoms.filter((atom: { id: string }) => next.atoms.some((other: { id: string }) => atom.id === other.id))).toHaveLength(2)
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
    extra.assets[0].metadata.entryChunks!['/fixture/root/unknown-entry.ts'] = [extra.assets[0].filename]
    expect(() => capturePackingGraph(extra.plan, extra.roots, extra.assets)).toThrow('serialized entry mapping key set differs')
  })
  it('distinguishes placement and elected requiring entries even if they differ', () => {
    const a = makeGraph('/fixture/root')
    const [first, second, shared] = a.plan.chunks
    const entry = a.plan.entryPoints[1].module.path
    a.plan.requiredChunksByEntryPath.set(entry, [second, shared, first])
    a.assets[0].metadata.entryChunks![entry].push(a.assets[0].filename)
    const graph = capturePackingGraph(a.plan, a.roots, a.assets)
    expect(graph.groups.some((group: { placement: string[], requiredBy: string[] }) => group.placement.length === 1 && group.requiredBy.length === 2)).toBe(true)
  })
})
