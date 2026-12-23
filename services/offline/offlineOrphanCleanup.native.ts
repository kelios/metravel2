import * as FileSystem from 'expo-file-system/legacy'
import type { OfflinePackageManifest } from './types'
import { withNativePackageMaintenance } from './packageStore.native'
import { finishNativeOfflineStartupSweep, isNativeOfflineAssetGenerationProtected } from './nativeOfflineAssetActivity'

export const OFFLINE_ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000
const MAX_INVENTORY = 512
const MAX_TOTAL_JSON_BYTES = 32 * 1024 * 1024
const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024
const MAX_DELETIONS = 64
const MAX_PAYLOAD_NODES = 100_000

type Entry = { exists: boolean; directory: boolean; size: number | null; modified: number | null }
type InventoryFs = { list: (uri: string) => Promise<string[]>; info: (uri: string) => Promise<Entry>; read: (uri: string) => Promise<string>; remove: (uri: string) => Promise<void> }
type PayloadFile = { key: string; uri: string; kind: 'final' | 'ambiguous'; info: Entry }
const ownSegment = (name: string) => !!name && name !== '.' && name !== '..'
  && !name.includes('/') && !name.includes('\\')
  && !Array.from(name).some(character => character.charCodeAt(0) <= 0x1f)
const child = (root: string, name: string) => root + encodeURIComponent(name)
// readDirectoryAsync returns literal filesystem names. Only URI segments
// (references produced by encodeURIComponent) are decoded, exactly once.
function literalKeyIdentity(key: string): string | null {
  return ownSegment(key) && /^(?:article|travel|quest|game|map-region):[^:]+/.test(key) ? key : null
}
function uriKeyIdentity(segment: string): string | null {
  try { return literalKeyIdentity(decodeURIComponent(segment)) } catch { return null }
}
const generationPattern = /^(\d{10,16})-[a-z0-9]+$/
function payloadName(name: string, catalogKeys: ReadonlySet<string>) {
  if (!ownSegment(name) || !name.endsWith('.json')) return null
  const key = literalKeyIdentity(name.slice(0, -5))
  if (!key) return null
  // A valid source ID can itself end in '.<timestamp>-<nonce>.backup'.
  // V1 payloads have no transaction identity. Never remove an ambiguous
  // legacy filename based on the suffix alone, even for an absent base row.
  const transactionShaped = /\.\d{10,16}-[a-z0-9]+\.(?:staging|backup)\.json$/.test(name)
  return { key, kind: transactionShaped && !catalogKeys.has(key) ? 'ambiguous' as const : 'final' as const }
}
function generationIdentity(uri: string): string | null {
  const marker = '/offline-content/v1/assets/'
  const at = uri.lastIndexOf(marker)
  if (at < 0) return null
  const [rawKey, generation] = uri.slice(at + marker.length).split('/')
  const key = rawKey && uriKeyIdentity(rawKey)
  return key && generationPattern.test(generation ?? '') ? JSON.stringify([key, generation]) : null
}
/** Legacy nested HTML can carry a local URI outside assets[]. Parse strings
 * once, so inventory work stays bounded instead of comparing every payload
 * against every candidate directory. Unknown local reference prevents sweep. */
function collectNestedReferences(root: unknown, referenced: Set<string>): boolean {
  const stack: unknown[] = [root]
  let visited = 0
  const marker = '/offline-content/v1/assets/'
  while (stack.length) {
    if (++visited > MAX_PAYLOAD_NODES) return false
    const value = stack.pop()
    if (typeof value === 'string') {
      let from = 0
      while (true) {
        const at = value.indexOf(marker, from)
        if (at < 0) break
        const tail = value.slice(at + marker.length)
        const match = /^([^/]+)\/(\d{10,16}-[a-z0-9]+)\//.exec(tail)
        if (!match) return false
        const key = uriKeyIdentity(match[1])
        if (!key) return false
        referenced.add(JSON.stringify([key, match[2]]))
        if (referenced.size > MAX_PAYLOAD_NODES) return false
        from = at + marker.length + match[0].length
      }
    } else if (value && typeof value === 'object') {
      const values = Object.values(value)
      if (stack.length + values.length > MAX_PAYLOAD_NODES) return false
      for (const item of values) stack.push(item)
    }
  }
  return true
}

const expired = (info: Entry, timestamp: number | undefined, now: number) => info.exists && info.modified !== null
  && timestamp !== undefined && timestamp > 0 && info.modified > 0
  && now - timestamp >= OFFLINE_ORPHAN_GRACE_MS && now - info.modified >= OFFLINE_ORPHAN_GRACE_MS

/** Complete inventory before deleting anything. Never use a partial or damaged
 * manifest/payload as proof of orphan ownership. Recovery backups for visible
 * or hidden catalog rows remain protected, as do shared asset references. */
export async function sweepNativeOfflineOrphans({ root, manifests, fs, now, protectedGeneration, busyKey }: {
  root: string; manifests: readonly OfflinePackageManifest[]; fs: InventoryFs; now: number;
  protectedGeneration: (uri: string) => boolean; busyKey: (key: string) => boolean
}): Promise<number> {
  if (!root.startsWith('file:///') || !root.endsWith('/offline-content/v1/')) return 0
  const rootInfo = await fs.info(root)
  if (!rootInfo.exists || !rootInfo.directory) return 0
  const names = await fs.list(root)
  if (names.length > MAX_INVENTORY || manifests.length > MAX_INVENTORY) return 0
  const catalogKeys = new Set(manifests.map(item => item.key))
  const files: PayloadFile[] = []
  for (const name of names.filter(entry => entry.endsWith('.json'))) {
    const parsed = payloadName(name, catalogKeys)
    if (!parsed) return 0
    const uri = child(root, name)
    const info = await fs.info(uri)
    if (!info.exists || info.directory) return 0
    files.push({ ...parsed, uri, info })
  }
  const finalKeys = new Set(files.filter(file => file.kind === 'final').map(file => file.key))
  // A possible recovery backup is not authoritative proof of a ready row.
  // Preserve all files (and their referenced assets) if the ready row lacks
  // an unambiguous canonical payload. Normal store recovery remains separate.
  for (const item of manifests) if (item.status === 'ready' && !finalKeys.has(item.key)) return 0
  const referenced = new Set<string>()
  let total = 0
  for (const file of files) {
    if (file.info.size === null || file.info.size <= 0 || file.info.size > MAX_PAYLOAD_BYTES || total + file.info.size > MAX_TOTAL_JSON_BYTES) return 0
    total += file.info.size
    const raw = await fs.read(file.uri)
    if (raw.length > file.info.size || raw.length > MAX_PAYLOAD_BYTES) return 0
    let parsed: unknown
    try { parsed = JSON.parse(raw) } catch { return 0 }
    const payload = parsed as { schemaVersion?: unknown; assets?: unknown; snapshot?: unknown } | null
    if (!payload || payload.schemaVersion !== 1 || !('snapshot' in payload) || !Array.isArray(payload.assets)) return 0
    for (const item of payload.assets) {
      if (!item || typeof item.uri !== 'string') return 0
      if (!item.uri.includes('/offline-content/v1/assets/')) continue
      const identity = generationIdentity(item.uri)
      if (!identity) return 0
      referenced.add(identity)
    }
    if (!collectNestedReferences(payload.snapshot, referenced)) return 0
  }
  const assetRoot = root + 'assets/'
  const assetInfo = await fs.info(assetRoot)
  const candidates: Array<{ key: string; generation: string; uri: string; info: Entry }> = []
  if (assetInfo.exists) {
    if (!assetInfo.directory) return 0
    const keys = await fs.list(assetRoot)
    if (keys.length > MAX_INVENTORY) return 0
    let count = 0
    for (const rawKey of keys) {
      const key = literalKeyIdentity(rawKey)
      if (!key || busyKey(key)) continue
      const keyRoot = child(assetRoot, rawKey) + '/'
      const keyInfo = await fs.info(keyRoot)
      if (!keyInfo.exists || !keyInfo.directory) continue
      const generations = await fs.list(keyRoot)
      count += generations.length
      if (count > MAX_INVENTORY) return 0
      for (const generation of generations) {
        const match = generationPattern.exec(generation)
        if (!match || referenced.has(JSON.stringify([key, generation]))) continue
        const uri = child(keyRoot, generation) + '/'
        if (protectedGeneration(uri) || protectedGeneration(`${assetRoot}${encodeURIComponent(key)}/${generation}/`)) continue
        const info = await fs.info(uri)
        if (info.directory && expired(info, Number(match[1]), now)) candidates.push({ key, generation, uri, info })
      }
    }
  }
  let removed = 0
  for (const candidate of candidates) {
    if (removed >= MAX_DELETIONS) break
    const current = await fs.info(candidate.uri)
    if (!current.directory || current.modified !== candidate.info.modified || busyKey(candidate.key)
      || protectedGeneration(candidate.uri) || protectedGeneration(`${assetRoot}${encodeURIComponent(candidate.key)}/${candidate.generation}/`)) continue
    await fs.remove(candidate.uri)
    removed++
  }
  return removed
}

const nativeFs: InventoryFs = {
  list: uri => FileSystem.readDirectoryAsync(uri),
  info: async uri => {
    const item = await FileSystem.getInfoAsync(uri)
    return { exists: item.exists, directory: item.exists && item.isDirectory,
      size: item.exists && typeof item.size === 'number' && Number.isSafeInteger(item.size) ? item.size : null,
      modified: item.exists && typeof item.modificationTime === 'number' && Number.isFinite(item.modificationTime) ? item.modificationTime * 1000 : null }
  },
  read: uri => FileSystem.readAsStringAsync(uri),
  remove: uri => FileSystem.deleteAsync(uri, { idempotent: true }),
}

export async function runOfflineOrphanCleanup(manifests: readonly OfflinePackageManifest[], busyKey: (key: string) => boolean): Promise<number> {
  try {
    if (!FileSystem.documentDirectory) return 0
    return await withNativePackageMaintenance(() => sweepNativeOfflineOrphans({
      root: `${FileSystem.documentDirectory}offline-content/v1/`, manifests, fs: nativeFs, now: Date.now(),
      protectedGeneration: isNativeOfflineAssetGenerationProtected, busyKey,
    }))
  } finally { finishNativeOfflineStartupSweep() }
}
