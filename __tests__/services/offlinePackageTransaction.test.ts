import AsyncStorage from '@react-native-async-storage/async-storage'
import { OfflineCatalog } from '@/services/offline/offlineCatalog'
import { commitOfflinePackageTransaction } from '@/services/offline/offlinePackageTransaction'
import type { OfflinePackageManifest } from '@/services/offline/types'
import { devWarn } from '@/utils/logger'

const mockPackages = new Map<string, unknown>()
const mockRead = jest.fn(async (key: string) => mockPackages.get(key) ?? null)
const mockWrite = jest.fn(async (key: string, value: unknown) => {
  mockPackages.set(key, value)
  return { bytes: 42, includesAssetBytes: false }
})
const mockRemove = jest.fn(async (_key: string) => undefined)
const mockRemoveAssets = jest.fn(async (_assets: unknown) => undefined)
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'))
jest.mock('@/services/offline/packageStore', () => ({
  __esModule: true, default: {
    read: (key: string) => mockRead(key),
    write: (...args: [string, unknown]) => mockWrite(...args),
    remove: (...args: [string]) => mockRemove(...args),
  },
}))
jest.mock('@/services/offline/offlineAssets', () => ({ __esModule: true, default: { remove: (assets: unknown) => mockRemoveAssets(assets) } }))
jest.mock('@/utils/logger', () => ({ ...jest.requireActual('@/utils/logger'), devWarn: jest.fn() }))

const input = { key: 'quest:test', sourceId: 'test', type: 'quest' as const, route: '/quests/1/test', title: 'Fixture', pinned: true }
const oldAsset = { id: 'old', uri: 'file:///cache/old.png', bytes: 10 }
const newAsset = { id: 'new', uri: 'file:///cache/new.png', bytes: 20 }
const stage = { snapshot: { version: 2 }, assets: [newAsset] }

beforeEach(async () => {
  mockPackages.clear(); jest.clearAllMocks(); await AsyncStorage.clear()
})

it('failed staging owns its partial cleanup; cancellation before commit releases only staged files', async () => {
  const remove = jest.fn(async () => undefined)
  const commit = jest.fn(async () => ({ manifest: { key: input.key } as OfflinePackageManifest, stagedAssetsAccepted: true }))
  await expect(commitOfflinePackageTransaction({ stage: async () => { throw Error('stage failed') }, commit, remove })).rejects.toThrow('stage failed')
  expect(remove).not.toHaveBeenCalled()
  const controller = new AbortController()
  controller.abort()
  await expect(commitOfflinePackageTransaction({ stage: () => stage, commit, signal: controller.signal, remove })).rejects.toMatchObject({ name: 'AbortError' })
  expect(remove).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalledWith([newAsset])
  expect(commit).not.toHaveBeenCalled()
})

it('preserved pinned package rejects staging ownership; only staged files removed once', async () => {
  const catalog = new OfflineCatalog()
  const previous = await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  const remove = jest.fn(async () => undefined)
  const result = await commitOfflinePackageTransaction({
    stage: () => stage, remove,
    commit: staged => catalog.saveWithDisposition({ ...input, ...staged, pinned: false, preservePinnedReady: true }),
  })
  expect(result).toEqual(previous)
  expect(remove).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalledWith([newAsset])
  expect(mockRemoveAssets).not.toHaveBeenCalled()
  expect(await catalog.read(input.key, undefined, { markOpened: false })).toEqual({ version: 1 })
})

it('successful commit remains ready even when observers/final progress and migration throw', async () => {
  const catalog = new OfflineCatalog()
  await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  const dispose = catalog.subscribe(() => { throw Error('observer failed') })
  const remove = jest.fn(async () => undefined)
  try {
    const result = await commitOfflinePackageTransaction({
      stage: () => stage, remove, includePhotos: true,
      commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
      onProgress: done => { if (done > 0) throw Error('final progress failed') },
      afterCommit: () => { throw Error('migration failed') },
    })
    expect(result.status).toBe('ready')
    expect(remove).not.toHaveBeenCalled()
    expect(mockRemoveAssets).toHaveBeenCalledWith([oldAsset])
    expect(devWarn).toHaveBeenCalledWith('[offlinePackageTransaction] post-commit progress notification failed')
    expect(devWarn).toHaveBeenCalledWith('[offlinePackageTransaction] post-commit migration failed')
    expect(await catalog.read(input.key, undefined, { markOpened: false })).toEqual({ version: 2 })
  } finally { dispose() }
})

it('manifest failure restores former snapshot and removes only staged bytes; uncertain rollback retains them', async () => {
  const catalog = new OfflineCatalog()
  await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  const remove = jest.fn(async () => undefined)
  const storageWrite = jest.mocked(AsyncStorage.setItem)
  storageWrite.mockRejectedValueOnce(Error('manifest failed'))
  await expect(commitOfflinePackageTransaction({
    stage: () => stage, remove, commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
  })).rejects.toThrow('manifest failed')
  expect(remove).toHaveBeenCalledWith([newAsset])
  expect(remove).toHaveBeenCalledTimes(1)
  expect(await catalog.read(input.key, undefined, { markOpened: false })).toEqual({ version: 1 })
  expect(mockRemoveAssets).not.toHaveBeenCalled()
  remove.mockClear()
  // First current payload write succeeds; the restoration write fails.
  mockWrite.mockImplementationOnce(async (key, value) => {
    mockPackages.set(key, value)
    return { bytes: 42, includesAssetBytes: false }
  }).mockRejectedValueOnce(Error('restore failed'))
  storageWrite.mockRejectedValueOnce(Error('manifest failed again'))
  await expect(commitOfflinePackageTransaction({
    stage: () => stage, remove, commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
  })).rejects.toThrow('manifest failed again')
  expect(remove).not.toHaveBeenCalled()
  expect(devWarn).toHaveBeenCalledWith('[offlinePackageTransaction] rollback uncertain; staged assets retained')
})

it('ambiguous rejected payload replacement attempts rollback and retains potentially referenced staged assets if restore fails', async () => {
  const catalog = new OfflineCatalog()
  await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  const originalError = Error('move rejected after replacement')
  mockWrite.mockImplementationOnce(async (key, value) => {
    mockPackages.set(key, value)
    throw originalError
  }).mockRejectedValueOnce(Error('restore failed'))
  const remove = jest.fn(async () => undefined)
  await expect(commitOfflinePackageTransaction({ stage: () => stage, remove,
    commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
  })).rejects.toBe(originalError)
  expect(mockWrite).toHaveBeenCalledTimes(3)
  expect(mockPackages.get(input.key)).toMatchObject({ assets: [newAsset] })
  expect(remove).not.toHaveBeenCalled()
  expect(devWarn).toHaveBeenCalledWith('[offlineCatalog] payload rollback failed')
})

it('manifest rollback failure preserves the original replacement failure', async () => {
  const catalog = new OfflineCatalog()
  await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  const originalError = Error('move rejected')
  mockWrite.mockRejectedValueOnce(originalError)
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(Error('manifest restore failed'))
  const remove = jest.fn(async () => undefined)
  await expect(commitOfflinePackageTransaction({ stage: () => stage, remove,
    commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
  })).rejects.toBe(originalError)
  expect(remove).not.toHaveBeenCalled()
  expect(devWarn).toHaveBeenCalledWith('[offlineCatalog] manifest rollback failed')
})


it('unreadable ready payload fails closed before replacement; retry can recover former bytes', async () => {
  const catalog = new OfflineCatalog()
  const original = await catalog.save({ ...input, snapshot: { version: 1 }, assets: [oldAsset] })
  mockRead.mockResolvedValueOnce(null)
  const remove = jest.fn(async () => undefined)
  await expect(commitOfflinePackageTransaction({ stage: () => stage, remove,
    commit: staged => catalog.saveWithDisposition({ ...input, ...staged }),
  })).rejects.toThrow('OFFLINE_READY_PAYLOAD_UNAVAILABLE')
  expect(mockWrite).toHaveBeenCalledTimes(1)
  expect(mockRemove).not.toHaveBeenCalled()
  expect(remove).toHaveBeenCalledWith([newAsset])
  expect(await catalog.read(input.key, undefined, { markOpened: false })).toEqual({ version: 1 })
  expect(await catalog.save({ ...input, snapshot: { version: 2 }, preservePinnedReady: true })).toEqual(original)
})
