import { OFFLINE_ORPHAN_GRACE_MS, sweepNativeOfflineOrphans } from '@/services/offline/offlineOrphanCleanup.native'
import type { OfflinePackageManifest } from '@/services/offline/types'
import { finishNativeOfflineStartupSweep as finishViaAssetAdapter } from '@/services/offline/offlineAssets.native'
import { finishNativeOfflineStartupSweep } from '@/services/offline/nativeOfflineAssetActivity'

jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///fixture/' }))
it('exposes the same native startup generation tracker through the loaded asset adapter', () => {
  expect(finishViaAssetAdapter).toBe(finishNativeOfflineStartupSweep)
})
const root = 'file:///fixture/offline-content/v1/'
const now = 1_800_000_000_000
const stale = now - OFFLINE_ORPHAN_GRACE_MS - 1000
const oldGeneration = `${stale}-abc`
const recentGeneration = `${now}-def`
const assetRoot = `${root}assets/`
const keyRoot = (key: string) => assetRoot + encodeURIComponent(key) + '/'
const directory = (key: string, generation = oldGeneration) => keyRoot(key) + generation + '/'
const info = (isDirectory: boolean, modified: number, size: number | null = null) => ({ exists: true, directory: isDirectory, modified, size })
const manifest = (key: string, status: 'ready' | 'failed' = 'ready') => ({ key, status, bytes: 42, authScope: 'user:fixture' } as OfflinePackageManifest)
function fixture() {
  const entries = new Map<string, ReturnType<typeof info>>()
  const lists = new Map<string, string[]>()
  const texts = new Map<string, string>()
  const fs = {
    list: jest.fn(async (uri: string) => lists.get(uri) ?? []),
    info: jest.fn(async (uri: string) => entries.get(uri) ?? { exists: false, directory: false, modified: null, size: null }),
    read: jest.fn(async (uri: string) => { if (!texts.has(uri)) throw Error('missing'); return texts.get(uri)! }),
    remove: jest.fn(async (uri: string) => { entries.delete(uri); texts.delete(uri) }),
  }
  entries.set(root, info(true, stale)); lists.set(root, ['assets'])
  entries.set(assetRoot, info(true, stale)); lists.set(assetRoot, [])
  const addPayload = (name: string, assets: string[] = [], snapshot: unknown = {}) => {
    const uri = root + encodeURIComponent(name)
    const text = JSON.stringify({ schemaVersion: 1, snapshot, assets: assets.map(asset => ({ id: 'fixture', uri: asset, bytes: 1 })) })
    lists.get(root)!.push(name); texts.set(uri, text); entries.set(uri, info(false, stale, text.length))
    return uri
  }
  const addDir = (key: string, generation = oldGeneration, modified = stale) => {
    const base = keyRoot(key), dir = directory(key, generation)
    if (!lists.has(base)) { lists.get(assetRoot)!.push(key); entries.set(base, info(true, stale)); lists.set(base, []) }
    lists.get(base)!.push(generation); entries.set(dir, info(true, modified))
    return dir
  }
  return { entries, lists, texts, fs, addPayload, addDir }
}

it('deletes only unreferenced generations, preserving active, recent, shared and ambiguous legacy transaction files', async () => {
  const f = fixture()
  const shared = f.addDir('article:shared')
  const nested = f.addDir('quest:nested')
  const orphan = f.addDir('article:orphan')
  const stagedAssets = f.addDir('article:staged-assets')
  const active = f.addDir('article:active')
  f.addDir('article:recent', recentGeneration, now)
  const recovery = f.addDir('quest:recovery')
  f.addPayload('article:ready.json', [shared + '0.png'], { html: `<img src="${nested}0.png">` })
  f.addPayload(`quest:backup.${stale}-abc.backup.json`, [recovery + '1.png'])
  f.addPayload(`article:discard.${stale}-abc.staging.json`, [stagedAssets + '0.png'])
  f.addPayload(`article:removed.${stale}-abc.backup.json`)
  f.addPayload('quest:backup.json')
  const ready = manifest('article:ready'), protectedBackup = manifest('quest:backup')
  const result = await sweepNativeOfflineOrphans({ root, manifests: [ready, protectedBackup], fs: f.fs, now,
    protectedGeneration: uri => uri === active, busyKey: () => false })
  expect(result).toBe(1)
  expect(f.fs.remove.mock.calls).toEqual([[orphan]])
  expect(ready.bytes).toBe(42)
  expect(protectedBackup.bytes).toBe(42)
})
it('missing ready payload or unreadable remaining file prevents any deletion, including old temporary files', async () => {
  const f = fixture(); f.addDir('article:orphan')
  f.addPayload(`article:discard.${stale}-abc.staging.json`)
  expect(await sweepNativeOfflineOrphans({ root, manifests: [manifest('article:missing')], fs: f.fs, now, protectedGeneration: () => false, busyKey: () => false })).toBe(0)
  expect(f.fs.remove).not.toHaveBeenCalled()
  const broken = f.addPayload('article:broken.json')
  f.texts.set(broken, '{invalid')
  expect(await sweepNativeOfflineOrphans({ root, manifests: [], fs: f.fs, now, protectedGeneration: () => false, busyKey: () => false })).toBe(0)
  expect(f.fs.remove).not.toHaveBeenCalled()
})
it('rechecks in-process download generation at deletion boundary', async () => {
  const f = fixture(); const staged = f.addDir('article:staging')
  let checking = 0
  const result = await sweepNativeOfflineOrphans({ root, manifests: [], fs: f.fs, now,
    protectedGeneration: uri => uri === staged && ++checking >= 3, busyKey: () => false })
  expect(result).toBe(0)
  expect(f.fs.remove).not.toHaveBeenCalled()
})

it('preserves a cross-owner literal-percent asset reference and exact canonical suffix collision', async () => {
  const f = fixture()
  const percent = f.addDir('article:a%2Bb')
  const decoded = f.addDir('article:a+b')
  const collisionKey = `quest:foo.${stale}-abc.backup`
  const collision = f.addDir(collisionKey)
  const canonical = f.addPayload(`${collisionKey}.json`, [collision + '0.png'])
  f.addPayload('article:other-owner.json', [percent + '0.png'])
  const result = await sweepNativeOfflineOrphans({ root, manifests: [manifest(collisionKey), { ...manifest('article:other-owner'), authScope: 'user:other-fixture' }], fs: f.fs, now,
    protectedGeneration: () => false, busyKey: () => false })
  expect(result).toBe(1)
  expect(f.fs.remove.mock.calls).toEqual([[decoded]])
  expect(f.entries.has(percent)).toBe(true)
  expect(f.entries.has(canonical)).toBe(true)
  expect(f.entries.has(collision)).toBe(true)
})
it('does not infer an authoritative ready package from an ambiguous legacy backup filename', async () => {
  const f = fixture()
  f.addDir('article:orphan')
  f.addPayload(`quest:missing.${stale}-abc.backup.json`)
  expect(await sweepNativeOfflineOrphans({ root, manifests: [manifest('quest:missing')], fs: f.fs, now,
    protectedGeneration: () => false, busyKey: () => false })).toBe(0)
  expect(f.fs.remove).not.toHaveBeenCalled()
})
