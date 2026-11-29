import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const { createCodec, prepareWebChunkMetadata, prelude, COMPLETION_KEY } = require('../../scripts/lib/webChunkMetadataCodec')
const { expandPaths, VERSION } = require('../../scripts/lib/webChunkMetadataRuntime')
const { readChunkMetadataRegistry, registryFromSources, stripCompactChunkMetadata, moduleDependencyMaps } = require('../../scripts/lib/webChunkMetadataArtifact')
const { parseChunk, createChunkDependencyIndex } = require('../../scripts/lib/webChunkGraph')
const expoRoot = path.dirname(require.resolve('@expo/metro-config/package.json'))
const { createGranularChunkingStrategy } = require(path.join(expoRoot, 'build/serializer/chunking/createGranularChunkingStrategy'))
const { precomputeChunkFilenames } = require(path.join(expoRoot, 'build/serializer/chunking/computeChunkFilenames'))
const CountingSet = require('@expo/metro/metro/lib/CountingSet').default

const definition = (id: number, paths: unknown) => `__d(function(g,r,i,a,m,e,d){},${id},{"0":7,"paths":${JSON.stringify(paths)}});`

describe('compact web chunk metadata', () => {
  it('interns exact caller maps, retaining order and different closures for one module ID', () => {
    const a = { name: 'a' }, b = { name: 'b' }
    const records = [{ paths: { 7: [a, b] } }, { paths: { 7: [b] } }, { paths: { 9: [a, b] } }, { paths: { 7: [a, b] } }]
    const codec = createCodec(records, (file: any) => file.name)
    expect(codec.stable.f).toEqual(['a', 'b'])
    expect(codec.stable.c).toHaveLength(2)
    expect(codec.stable.m).toHaveLength(3)
    const table = codec.table((file: any) => `/${file.name}.js?revision=1`)
    expect(expandPaths([VERSION, codec.recordIds.get(records[0])], table)).toEqual({ 7: ['/a.js?revision=1', '/b.js?revision=1'] })
    expect(expandPaths([VERSION, codec.recordIds.get(records[1])], table)).toEqual({ 7: ['/b.js?revision=1'] })
    expect(expandPaths([codec.recordIds.get(records[0])], table)).toBe(expandPaths([VERSION, codec.recordIds.get(records[0])], table))
    expect(expandPaths([codec.recordIds.get(records[1])], table)).toEqual({ 7: ['/b.js?revision=1'] })
    expect(codec.recordIds.get(records[0])).toBe(codec.recordIds.get(records[3]))
    expect(createCodec(records.slice().reverse(), (file: any) => file.name).stable).toEqual(codec.stable)
  })

  it.each([null, undefined, '/worker.js', {}, { 4: '/worker.js' }, { 4: null }, { 4: [] }])('keeps the legacy shape and identity: %j', (paths) => {
    expect(expandPaths(paths)).toBe(paths)
  })

  it.each([
    ['descriptor version', ['mc2', 0], { v: 'mc1', f: ['/a'], c: [[0]], m: [{ 7: 0 }], p: '' }],
    ['missing registry', ['mc1', 0], undefined],
    ['map reference', ['mc1', 9], { v: 'mc1', f: ['/a'], c: [[0]], m: [{ 7: 0 }], p: '' }],
    ['file reference', ['mc1', 0], { v: 'mc1', f: ['/a'], c: [[1]], m: [{ 7: 0 }], p: '' }],
    ['closure reference', ['mc1', 0], { v: 'mc1', f: ['/a'], c: [[0]], m: [{ 7: 1 }], p: '' }],
    ['duplicate file', ['mc1', 0], { v: 'mc1', f: ['/a', '/a'], c: [[0]], m: [{ 7: 0 }], p: '' }],
    ['duplicate closure file', ['mc1', 0], { v: 'mc1', f: ['/a'], c: [[0, 0]], m: [{ 7: 0 }], p: '' }],
    ['duplicate closure', ['mc1', 0], { v: 'mc1', f: ['/a'], c: [[0], [0]], m: [{ 7: 0 }], p: '' }],
    ['duplicate map', ['mc1', 0], { v: 'mc1', f: ['/a'], c: [[0]], m: [{ 7: 0 }, { 7: 0 }], p: '' }],
  ])('fails closed for %s', (_label, descriptor, registry) => {
    expect(() => expandPaths(descriptor, registry)).toThrow('Invalid web chunk metadata')
  })

  it.each([
    { label: 'empty', descriptor: [] },
    { label: 'extra value', descriptor: [0, 1, 2] },
    { label: 'negative', descriptor: [-1] },
    { label: 'fractional', descriptor: [0.5] },
    { label: 'unsafe', descriptor: [Number.MAX_SAFE_INTEGER + 1] },
    { label: 'NaN', descriptor: [NaN] },
    { label: 'infinite', descriptor: [Infinity] },
    { label: 'string index', descriptor: ['0'] },
    { label: 'missing map', descriptor: [1] },
  ])('rejects an invalid singleton descriptor: $label', ({ descriptor }) => {
    expect(() => expandPaths(descriptor, { v: VERSION, f: ['/a'], c: [[0]], m: [{ 7: 0 }], p: '' })).toThrow('Invalid web chunk metadata')
  })

  it('validates the registry version for an untagged singleton', () => {
    expect(() => expandPaths([0], { v: 'mc2', f: ['/a'], c: [[0]], m: [{ 7: 0 }], p: '' })).toThrow('registry version')
  })

  it.each([
    { format: 'singleton', descriptor: [0] },
    { format: 'legacy tagged', descriptor: [VERSION, 0] },
  ])('reads only actual factories and strips validated $format service data', ({ descriptor }) => {
    const table = { v: 'mc1', f: ['/a.js'], c: [[0]], m: [{ 7: 0 }], p: '' }
    const runtime = prelude(table)
    expect(readChunkMetadataRegistry(runtime)).toEqual(table)
    const misleading = `var text=${JSON.stringify(runtime + definition(999, ['mc1', 0]))};`
    expect(readChunkMetadataRegistry(misleading)).toBeNull()
    expect(parseChunk(misleading).size).toBe(0)
    const source = definition(1, descriptor) + `globalThis[${JSON.stringify(COMPLETION_KEY)}]();` + misleading
    const stripped = stripCompactChunkMetadata(source, table)
    expect(stripped).toBe('__d(function(g,r,i,a,m,e,d){},1,{"0":7});' + misleading)
    expect(parseChunk(source, table).get(1)).toEqual({ deps: [], paths: new Map([[7, ['/a.js']]]) })
    expect(() => parseChunk(source)).toThrow('missing registry')
    expect(() => stripCompactChunkMetadata(source)).toThrow('missing registry')
    expect(() => registryFromSources([runtime, runtime])).toThrow('Duplicate')
    expect(() => readChunkMetadataRegistry(runtime.replace('"v":"mc1"', '"v":"mc2"'))).toThrow('registry version')
  })

  it('builds page dependency indexes from the emitted runtime registry', () => {
    const table = { v: 'mc1', f: ['/shared.js', '/route.js'], c: [[0, 1]], m: [{ 7: 0 }], p: '' }
    const files: Record<string, string> = {
      '/runtime.js': prelude(table), '/entry.js': definition(1, ['mc1', 0]),
      '/shared.js': '__d(function(){},8,[]);', '/route.js': '__d(function(){},7,[8]);',
    }
    const dependencies = createChunkDependencyIndex(['/runtime.js', '/entry.js'], (file: string) => files[file])
    expect(dependencies('/route.js')).toEqual(['/shared.js'])
  })

  it('decodes the packed filename registry identically in build tools and the browser', () => {
    const f = [
      '/preview/_expo/static/js/web/index-0123456789abcdef.js',
      '/preview/_expo/static/js/web/index-fedcba9876543210.js',
    ]
    const table = { v: 'mc1', f, c: [[0, 1]], m: [{ 7: 0 }], p: 'preview_' }
    const source = prelude(table, true)
    const packed = Buffer.from('0123456789abcdeffedcba9876543210', 'hex').toString('base64url')
    expect(source).toContain(packed)
    expect(source).not.toContain(f[0])
    expect(readChunkMetadataRegistry(source)).toEqual(table)
    const context = vm.createContext({ atob })
    vm.runInContext(source, context)
    expect(context.preview___METRAVEL_CHUNK_METADATA__).toEqual(table)
    expect(() => readChunkMetadataRegistry(source.replace(packed, '!'))).toThrow('packed file URLs')
    const corruptDecoder = source.replace(/,16,("[^"]+")\);$/, ',8,$1);')
    expect(() => vm.runInContext(corruptDecoder, context)).toThrow('packed file URLs')
    expect(() => readChunkMetadataRegistry(corruptDecoder)).toThrow('packed decoder arguments')
    const withoutDecoder = source.replace(/\/\*__METRAVEL_CHUNK_TABLE__\*\/.*?\((\{"v".*?\}),16,"[^"]+"\);$/s, '/*__METRAVEL_CHUNK_TABLE__*/$1;')
    expect(() => readChunkMetadataRegistry(withoutDecoder)).toThrow('packed decoder missing')
  })
})

const ROOT = '/codec-fixture'
function moduleFixture(name: string, body: string, dependencies: Array<[string, string | null]>) {
  const code = `__d(function(g,r,i,a,m,e,d){${body}});`
  return {
    path: path.join(ROOT, name), inverseDependencies: new CountingSet(), getSource: () => Buffer.from(code),
    dependencies: new Map(dependencies.map(([name, asyncType], key) => [String(key), {
      absolutePath: path.join(ROOT, name), data: { key: String(key), name, data: { asyncType } },
    }])),
    output: [{ type: 'js/module', data: { code, lineCount: 1, map: [] } }],
  }
}
async function serialize({ codec = true, value = 'one', extra = false, cycle = false, worker = false } = {}) {
  const entry = moduleFixture('entry.js', 'e.value="entry";', [['a.js', 'async'], ['b.js', 'async'], ...(extra ? [['extra.js', 'async'] as [string, string]] : []), ...(worker ? [['worker.js', 'worker'] as [string, string]] : [])])
  const a = moduleFixture('a.js', `e.value=${JSON.stringify(value)};`, [['shared.js', null], ...(cycle ? [['b.js', 'async'] as [string, string]] : [])])
  const b = moduleFixture('b.js', 'e.value="b";', [['shared.js', null], ...(cycle ? [['a.js', 'async'] as [string, string]] : [])])
  const shared = moduleFixture('shared.js', 'e.value="shared";', [])
  const modules = [entry, a, b, shared, ...(extra ? [moduleFixture('extra.js', 'e.value="extra";', [])] : []), ...(worker ? [moduleFixture('worker.js', 'e.value="worker";', [])] : [])]
  for (const module of modules) for (const dependency of module.dependencies.values()) {
    modules.find((target) => target.path === dependency.absolutePath)?.inverseDependencies.add(module.path)
  }
  const ids = new Map<string, number>()
  const options = {
    projectRoot: ROOT, serverRoot: ROOT, dev: false, modulesOnly: false, runModule: true, globalPrefix: '',
    createModuleId: (file: string) => { if (!ids.has(file)) ids.set(file, ids.size); return ids.get(file) },
    processModuleFilter: () => true, getRunModuleStatement: (id: number) => `__r(${id});`,
    serializerOptions: { exporting: true, splitChunks: true, includeSourceMaps: false },
  }
  const graph = { dependencies: new Map(modules.map((module) => [module.path, module])), entryPoints: new Set([entry.path]), transformOptions: { platform: 'web', customTransformOptions: { environment: 'client' } } }
  const runtime = fs.readFileSync(require.resolve('metro-runtime/src/polyfills/require'), 'utf8')
  const preModule = { ...moduleFixture('runtime.js', '', []), output: [{ type: 'js/script', data: { code: runtime, lineCount: runtime.split('\n').length, map: [] } }] }
  const context = {
    entryFile: entry.path, graph, options, preModules: [preModule],
    serializeChunkOptions: { chunkingStrategy: 'granular', includeSourceMaps: false },
    serializerConfig: codec ? { unstable_prepareWebChunkMetadata: prepareWebChunkMetadata } : {},
  }
  return { assets: await createGranularChunkingStrategy(context).serializeAsync(), ids }
}

describe('installed granular serialization and hashing', () => {
  it('roundtrips every emitted descriptor to the independent expanded asset metadata', async () => {
    const { assets } = await serialize({ cycle: true, worker: true })
    const table = registryFromSources(assets.map((asset: any) => asset.source))
    expect(table).not.toBeNull()
    let descriptors = 0
    let compactMaps = 0
    for (const asset of assets) {
      const definitions = parseChunk(asset.source, table)
      const emittedMaps = moduleDependencyMaps(asset.source).filter((module: any) => Array.isArray(module.map.paths))
      for (const module of emittedMaps) {
        expect(module.map.paths).toEqual([expect.any(Number)])
        compactMaps += 1
      }
      for (const [id, paths] of Object.entries(asset.metadata.paths)) {
        const actual = definitions.get(Number(id))?.paths
        for (const [target, files] of Object.entries(paths as object)) {
          expect(actual.get(Number(target))).toEqual(typeof files === 'string' ? [files] : files)
          descriptors += 1
        }
      }
      if (asset.originFilename === 'worker.js') {
        expect(emittedMaps).toHaveLength(0)
        expect(asset.source).not.toContain(COMPLETION_KEY)
      }
    }
    expect(descriptors).toBeGreaterThan(2)
    expect(compactMaps).toBeGreaterThan(0)
    const legacy = await serialize({ codec: false, cycle: true, worker: true })
    const delivery = (items: any[]) => items.map((asset) => ({
      origin: asset.originFilename, modules: asset.metadata.modulePaths,
      requires: asset.metadata.requires.map((file: string) => path.basename(file).replace(/-[a-f0-9]+\.js$/, '.js')),
    }))
    expect(delivery(assets)).toEqual(delivery(legacy.assets))
  })

  it('changes runtime filename for target body/allocation mutations and is deterministic for cycles', async () => {
    const first = await serialize({ cycle: true })
    const repeat = await serialize({ cycle: true })
    expect(repeat.assets).toEqual(first.assets)
    const runtime = (result: any) => result.assets.find((asset: any) => asset.filename.includes('__expo-metro-runtime-')).filename
    expect(runtime(await serialize({ cycle: true, value: 'two' }))).not.toBe(runtime(first))
    expect(runtime(await serialize({ cycle: true, extra: true }))).not.toBe(runtime(first))
    expect(runtime(await serialize({ cycle: false }))).not.toBe(runtime(first))
  })

  it('uses 64-bit web digests and only renames assets whose emitted code changes', async () => {
    const first = await serialize({ cycle: true })
    const second = await serialize({ cycle: true, value: 'two' })
    const files = new Set(first.assets.map((asset: any) => asset.filename))
    expect(files.size).toBe(first.assets.length)
    for (const file of files) expect(file).toMatch(/-[a-f0-9]{16}\.js$/)
    const renamed = first.assets.filter((before: any, index: number) => {
      const after = second.assets[index]
      expect(after.originFilename).toBe(before.originFilename)
      expect(after.filename === before.filename).toBe(after.source === before.source)
      return after.filename !== before.filename
    })
    expect(renamed.map((asset: any) => path.basename(asset.originFilename)).sort()).toEqual(['__expo-metro-runtime.js', 'a.js'])
    const legacy = await serialize({ codec: false })
    for (const asset of legacy.assets) expect(asset.filename).toMatch(/-[a-f0-9]{32}\.js$/)
  })

  it('keeps hash dependencies for a factory mixing a worker address with an array of URLs', async () => {
    const first = await serialize({ worker: true })
    const second = await serialize({ worker: true, value: 'two' })
    const entry = (result: typeof first) => result.assets.find((asset: any) => asset.originFilename === 'entry.js')
    expect(entry(second).source).not.toBe(entry(first).source)
    expect(entry(second).filename).not.toBe(entry(first).filename)
  })

  it('refuses colliding compact filenames and preserves legacy naming', () => {
    const chunk = (name: string) => ({
      name,
      getAsyncChunkTargets: () => [],
      getStableChunkSource: () => name,
      getFilename: () => '_expo/static/js/web/collision.js',
    })
    const chunks = [chunk('a'), chunk('b')]
    const legacy = precomputeChunkFilenames({ chunks, recomputeChunkNames: true })
    expect([...legacy.values()]).toEqual(chunks.map((item) => item.getFilename()))
    const compact = chunks.map((item) => ({
      ...item,
      getFilename: () => `_expo/static/js/web/${item.name}.js`,
      unstable_metravelChunkMetadata: {
        getHashTargets: () => [],
        getOutputFilename: item.getFilename,
      },
    }))
    expect(() => precomputeChunkFilenames({ chunks: compact, recomputeChunkNames: true }))
      .toThrow('Duplicate Metro chunk output filename: _expo/static/js/web/collision.js')
  })

  it('keeps the same completion signal when runtime precedes shared and entry', async () => {
    const { assets } = await serialize()
    const context = vm.createContext({ atob, __DEV__: false, __METRO_GLOBAL_PREFIX__: '', document: { currentScript: null } })
    context.global = context
    const runtime = assets.find((asset: any) => asset.filename.includes('__expo-metro-runtime-'))
    vm.runInContext(runtime.source, context)
    for (const asset of assets.filter((asset: any) => asset !== runtime && asset.metadata.isAsync)) {
      const url = `https://example.test/${asset.filename}`
      context.document.currentScript = { namespaceURI: 'http://www.w3.org/1999/xhtml', tagName: 'SCRIPT', src: url } as any
      vm.runInContext(asset.source, context)
      expect(context.__expo_chunk_completion__.has(url)).toBe(true)
    }
  })
})
