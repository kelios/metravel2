'use strict'

const path = require('node:path')
const CountingSet = require('@expo/metro/metro/lib/CountingSet').default
const { VERSION, REGISTRY_KEY, TABLE_MARKER, validateRegistry, expandPaths } = require('./webChunkMetadataRuntime')
const { DIGEST_PREFIX } = require('./webRuntimeBrotli')
const { descriptorOrder, replayForContext } = require('./webChunkMetadataReplay')

// Versioned private symbol is repeated in every async chunk, like Metro's __d/__r.
const COMPLETION_KEY = '__mtc1'
const CHUNK_DIGEST_LENGTH = 16
const CHUNK_URL = /^(.*\/_expo\/static\/js\/web\/)([^/]+)-([a-f0-9]{16})\.js$/

function getOutputFilename(filename) {
  const match = /-[0-9a-f]{32}\.js$/.exec(filename)
  if (!match) throw new Error(`Unexpected Metro web chunk filename: ${filename}`)
  return filename.slice(0, match.index + 1 + CHUNK_DIGEST_LENGTH) + '.js'
}

function packChunkFilenames(table) {
  const stems = []
  const digests = []
  let base
  for (const url of table.f) {
    const match = CHUNK_URL.exec(url)
    if (!match || (base !== undefined && base !== match[1])) {
      throw new Error(`Cannot pack Metro web chunk URL: ${url}`)
    }
    base = match[1]
    stems.push(match[2])
    digests.push(match[3])
  }
  const packedDigests = Buffer.from(digests.join(''), 'hex').toString('base64url')
  // h is the final field so it can be placed in a separate Brotli meta-block.
  return { ...table, f: stems, b: base, h: DIGEST_PREFIX + packedDigests }
}

// Also serialized as the runtime prelude's decoder. Keep it self-contained.
function expandPackedChunkFilenames(table, width, prefix) {
  if (!table || !Object.prototype.hasOwnProperty.call(table, 'h')) return table
  const bytesPerDigest = width / 2
  const bytes = Array.isArray(table.f) ? table.f.length * bytesPerDigest : 0
  const payload = typeof table.h === 'string' && table.h.startsWith(prefix) ? table.h.slice(prefix.length) : ''
  if (!Array.isArray(table.f) || !table.f.length || typeof table.b !== 'string'
      || !table.b.endsWith('/_expo/static/js/web/') || payload.length !== Math.ceil(bytes * 4 / 3)
      || !/^[A-Za-z0-9_-]+$/.test(payload)) {
    throw new Error('Invalid web chunk metadata: packed file URLs')
  }
  const digests = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
  if (digests.length !== bytes) throw new Error('Invalid web chunk metadata: packed digest length')
  table.f = table.f.map((stem, index) => {
    if (typeof stem !== 'string' || !stem || stem.includes('/')) {
      throw new Error('Invalid web chunk metadata: packed file stem')
    }
    const offset = index * bytesPerDigest
    let digest = ''
    for (let i = offset; i < offset + bytesPerDigest; i += 1) {
      digest += digests.charCodeAt(i).toString(16).padStart(2, '0')
    }
    return table.b + stem + '-' + digest + '.js'
  })
  delete table.b
  delete table.h
  return table
}

function virtualScript(code) {
  return {
    path: 'metravel-chunk-metadata',
    dependencies: new Map(),
    inverseDependencies: new CountingSet(),
    getSource: () => Buffer.from(code),
    output: [{ type: 'js/script/virtual', data: { code, lineCount: code.split('\n').length, map: [] } }],
  }
}

/** Intern exact maps of module ID -> ordered target-chunk arrays. */
function createCodec(records, targetKey, prefix = '', replay) {
  const targets = [...new Set(records.flatMap(({ paths }) => Object.values(paths).flat()))]
    .sort((a, b) => targetKey(a).localeCompare(targetKey(b), 'en'))
  const fileIds = new Map(targets.map((target, id) => [target, id]))
  const closureKeys = [...new Set(records.flatMap(({ paths }) => Object.values(paths)
    .map((files) => JSON.stringify(files.map((target) => fileIds.get(target))))))].sort()
  const closureIds = new Map(closureKeys.map((key, id) => [key, id]))
  const mapOf = (record) => Object.fromEntries(Object.entries(record.paths)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([id, files]) => [id, closureIds.get(JSON.stringify(files.map((target) => fileIds.get(target))))]))
  let mapKeys = [...new Set(records.map((record) => JSON.stringify(mapOf(record))))].sort()
  if (replay) {
    if (replay.reference.prefix !== prefix) throw new Error('Invalid stable async descriptor reference')
    const semantics = new Map()
    for (const record of records) {
      const key = JSON.stringify(mapOf(record)), meaning = replay.semanticMap(record)
      if (semantics.has(key) && semantics.get(key) !== meaning) throw new Error('Invalid stable async descriptor reference')
      semantics.set(key,meaning)
    }
    const ordered = descriptorOrder(mapKeys, semantics, replay.reference)
    mapKeys = ordered.keys
    console.info('[granular-chunks] async descriptor slots retained:', ordered.retained,
      'out of range:', ordered.outOfRange, 'unsupported:', ordered.unsupported, 'total:', mapKeys.length)
  }
  const mapIds = new Map(mapKeys.map((key, id) => [key, id]))
  const recordIds = new Map(records.map((record) => [record, mapIds.get(JSON.stringify(mapOf(record)))]))
  const table = (fileName) => ({
    v: VERSION,
    f: targets.map(fileName),
    c: closureKeys.map((key) => JSON.parse(key)),
    m: mapKeys.map((key) => JSON.parse(key)),
    p: prefix,
  })
  const stable = table(targetKey)
  validateRegistry(stable)
  return { targets, recordIds, table, stable }
}

function prelude(table, packFiles = false) {
  const registryKey = JSON.stringify(`${table.p}${REGISTRY_KEY}`)
  const completionKey = JSON.stringify(`${table.p}${COMPLETION_KEY}`)
  const expoCompletionKey = JSON.stringify(`${table.p}__expo_chunk_completion__`)
  const files = JSON.stringify(packFiles ? packChunkFilenames(table) : table)
  return `globalThis[${completionKey}]=function(){var s=typeof document!=="undefined"&&document.currentScript;if(s&&s.namespaceURI==="http://www.w3.org/1999/xhtml"&&s.tagName==="SCRIPT"&&typeof s.src==="string"&&s.src){var k=${expoCompletionKey};(globalThis[k]||(globalThis[k]=new Set())).add(s.src);}};globalThis[${registryKey}]=${TABLE_MARKER}(${expandPackedChunkFilenames})(${files},${CHUNK_DIGEST_LENGTH},${JSON.stringify(DIGEST_PREFIX)});`
}

/** Called after granular materialization/ID allocation, before Expo computes filenames. */
function prepareWebChunkMetadata(chunks, context, chunksByPath) {
  const ordered = [...chunks]
  const runtime = ordered.find((chunk) => chunk.isVendor && chunk.name === '/__expo-metro-runtime.js')
  if (!runtime || context.serializeChunkOptions?.chunkingStrategy !== 'granular'
      || context.options.dev || context.graph.transformOptions.platform !== 'web'
      || (context.graph.transformOptions.customTransformOptions?.environment ?? 'client') !== 'client'
      || !context.options.serializerOptions?.exporting) return
  const { getChunkUrl } = require('@expo/metro-config/build/serializer/exportPath')
  const { getBaseUrlOption } = require('@expo/metro-config/build/serializer/chunking/Chunk')
  const baseUrl = getBaseUrlOption(context.graph, context.options)
  const prefix = context.options.globalPrefix ?? ''
  const replay = replayForContext(context)
  const targetKey = (target) => target.name.startsWith('/__shared-') ? target.name.slice(1)
    : path.relative(context.options.projectRoot, target.name).replace(/\\/g, '/')
  // Placeholder filenames are data only; upstream still computes every real URL.
  const symbolicNames = new Map(ordered.map((chunk, id) => [chunk, `__metravel_symbolic_${id}.js`]))
  const symbolicTargets = new Map(ordered.map((chunk) => [getChunkUrl(baseUrl, symbolicNames.get(chunk)), chunk]))
  const records = []
  const byChunk = new Map()
  const directHashTargets = new Map()
  for (const chunk of ordered) {
    if (chunk.sealed || chunk === runtime) continue
    const serialize = chunk.strategy.getSerializationOptions(chunk, chunksByPath, symbolicNames)
    if (typeof serialize.unstable_getAsyncDependencyPath !== 'function') continue
    const modules = new Map()
    const legacyTargets = new Set()
    for (const module of [...chunk.deps].sort((a, b) => a.path.localeCompare(b.path, 'en'))) {
      const paths = {}, pathIdentities = {}
      let legacy = false
      const moduleTargets = new Set()
      for (const dependency of module.dependencies.values()) {
        if (!dependency.absolutePath || dependency.data.data.asyncType == null) continue
        const value = serialize.unstable_getAsyncDependencyPath(dependency)
        if (value == null) continue
        // Worker/scalar imports retain the complete original per-module representation.
        if (!Array.isArray(value)) legacy = true
        const targets = (Array.isArray(value) ? value : [value]).map((url) => {
          const target = symbolicTargets.get(url)
          if (!target) throw new Error(`Unknown symbolic web chunk target: ${url}`)
          moduleTargets.add(target)
          return target
        })
        if (!legacy) {
          const id = context.options.createModuleId(dependency.absolutePath)
          paths[id] = targets
          if (replay) {
            const identity = replay.identity(dependency.absolutePath)
            if (pathIdentities[id] && pathIdentities[id] !== identity) throw new Error('Invalid stable async descriptor reference')
            pathIdentities[id] = identity
          }
        }
      }
      if (legacy) {
        for (const target of moduleTargets) legacyTargets.add(target)
        continue
      }
      if (!Object.keys(paths).length) continue
      const record = { chunk, module, paths, pathIdentities }
      records.push(record)
      modules.set(module, record)
    }
    byChunk.set(chunk, modules)
    directHashTargets.set(chunk, legacyTargets)
  }
  if (!records.length) return
  const codec = createCodec(records, targetKey, prefix, replay)
  const completion = `globalThis[${JSON.stringify(`${prefix}${COMPLETION_KEY}`)}]();`
  const tables = new WeakMap()
  const getTable = (filenames) => {
    if (!filenames) return codec.stable
    if (!tables.has(filenames)) {
      tables.set(filenames, codec.table((target) => {
        const filename = filenames.get(target)
        if (!filename) throw new Error(`Missing compact web chunk filename: ${target.name}`)
        return getChunkUrl(baseUrl, filename)
      }))
    }
    return tables.get(filenames)
  }
  const plan = {
    getOutputFilename,
    getHashTargets(chunk) {
      return chunk === runtime ? codec.targets : directHashTargets.get(chunk)
    },
    getPrelude(chunk, filenames) {
      return chunk === runtime ? virtualScript(prelude(getTable(filenames), Boolean(filenames))) : null
    },
    getSerializationOptions(chunk, filenames) {
      if (chunk.sealed) return {}
      return {
        unstable_metravelChunkCompletion: completion,
        unstable_encodeAsyncPaths(module, actual) {
          const record = byChunk.get(chunk)?.get(module)
          if (!record) return undefined
          const descriptor = [codec.recordIds.get(record)]
          if (filenames) {
            const expected = expandPaths(descriptor, getTable(filenames))
            if (JSON.stringify(actual) !== JSON.stringify(expected)) {
              throw new Error(`Compact web chunk paths differ from upstream metadata: ${module.path}`)
            }
          }
          return descriptor
        },
      }
    },
  }
  // These links affect filenames only. Expo still owns delivery and standalone workers.
  for (const chunk of ordered) chunk.unstable_metravelChunkMetadata = plan
}

module.exports = { createCodec, prepareWebChunkMetadata, prelude, COMPLETION_KEY, CHUNK_DIGEST_LENGTH, expandPackedChunkFilenames }
