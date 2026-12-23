import { readAvailableOfflineStorageBytes } from '@/services/offline/offlineStorageSpace.ts'
import { readAvailableOfflineStorageBytes as readNative } from '@/services/offline/offlineStorageSpace.native'
import { getFreeDiskStorageAsync } from 'expo-file-system/legacy'

jest.mock('expo-file-system/legacy', () => ({ getFreeDiskStorageAsync: jest.fn() }))
const nativeEstimate = jest.mocked(getFreeDiskStorageAsync)
const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
function installBrowser(storage: unknown) {
  Object.defineProperty(globalThis, 'navigator', { value: { storage }, configurable: true })
}
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'navigator', original)
  else Reflect.deleteProperty(globalThis, 'navigator')
  jest.clearAllMocks()
})
it('uses the origin estimate and clamps an already exceeded quota without inventing space', async () => {
  installBrowser({ estimate: async () => ({ quota: 1000, usage: 150 }) })
  expect(await readAvailableOfflineStorageBytes()).toBe(850)
  installBrowser({ estimate: async () => ({ quota: 1000, usage: 1100 }) })
  expect(await readAvailableOfflineStorageBytes()).toBe(0)
  expect(nativeEstimate).not.toHaveBeenCalled()
})
it.each([undefined, null, {}, { quota: 1000 }, { usage: 5 }, { quota: Infinity, usage: 1 }, { quota: 1, usage: -1 }])('reports unknown for unsupported or malformed estimate %j', async value => {
  installBrowser({ estimate: async () => value })
  expect(await readAvailableOfflineStorageBytes()).toBeNull()
})
it('reports unknown for missing or denied browser API', async () => {
  installBrowser(undefined)
  expect(await readAvailableOfflineStorageBytes()).toBeNull()
  installBrowser({ estimate: async () => { throw new Error('denied') } })
  expect(await readAvailableOfflineStorageBytes()).toBeNull()
})
it('native free-space estimate is independent of the catalog, with full disk distinct from unknown', async () => {
  nativeEstimate.mockResolvedValueOnce(500).mockResolvedValueOnce(0).mockResolvedValueOnce(-1).mockRejectedValueOnce(new Error('unavailable'))
  expect(await readNative()).toBe(500)
  expect(await readNative()).toBe(0)
  expect(await readNative()).toBeNull()
  expect(await readNative()).toBeNull()
})
