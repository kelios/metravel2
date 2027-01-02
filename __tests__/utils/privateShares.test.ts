// #4705: архив личных данных не лежит в кэше телефона бессрочно и не переживает
// смену владельца, а файлы маршрутов уборка не трогает.
import { Platform } from 'react-native'

const mockFiles = new Map<string, number>()
const mockDirs = new Set<string>()
const mockShareSheet = jest.fn(async (_uri: string) => undefined)
jest.mock('@/utils/catalogMatchScope', () => ({ getCatalogMatchScopeKey: () => 'session' }))
jest.mock('@/utils/fileTransfer', () => ({
  resolveCacheDirectory: () => 'file:///cache/',
  isShareAvailable: async () => true,
  shareAsync: (uri: string) => mockShareSheet(uri),
  createDirectoryAsync: async (uri: string) => { mockDirs.add(uri) },
  writeAsStringAsync: async (uri: string) => { mockFiles.set(uri, Date.now()) },
  inspectCacheEntry: async (uri: string) => ({
    exists: mockDirs.has(uri) || mockFiles.has(uri), isDirectory: mockDirs.has(uri), modifiedMs: mockFiles.get(uri) ?? null,
  }),
  listCacheDirectory: async (root: string) => [...mockDirs].filter(dir => dir.startsWith(root) && dir !== root)
    .map(dir => dir.slice(root.length).replace(/\/$/, '')),
  deleteAsync: async (uri: string) => {
    for (const dir of [...mockDirs]) if (dir.startsWith(uri)) mockDirs.delete(dir)
    for (const path of [...mockFiles.keys()]) if (path.startsWith(uri)) mockFiles.delete(path)
  },
}))

import { clearPrivateShares, shareRouteFile } from '@/utils/routeExport/shareRouteFile.native'

const PRIVATE = 'file:///cache/metravel-private-share-v1/'
const ROUTES = 'file:///cache/metravel-route-share-v1/'
const DAY = 24 * 60 * 60 * 1000
const share = (isPrivate: boolean) => shareRouteFile({
  filename: isPrivate ? 'data.json' : 'route.gpx', fallbackName: 'file.bin', text: 'x', mimeType: 'text/plain', dialogTitle: '', isPrivate,
}, () => true)
const under = (root: string) => [...mockFiles.keys()].filter(path => path.startsWith(root))
const originalOS = Platform.OS

beforeEach(() => { jest.clearAllMocks(); mockFiles.clear(); mockDirs.clear() })
afterEach(() => { (Platform as { OS: string }).OS = originalOS; jest.restoreAllMocks() })

describe('android', () => {
  beforeEach(() => { (Platform as { OS: string }).OS = 'android' })

  it('keeps private files apart and removes only them when the owner changes', async () => {
    await expect(share(true)).resolves.toBe(true)
    await expect(share(false)).resolves.toBe(true)
    expect(under(PRIVATE).some(path => path.endsWith('/data.json'))).toBe(true)
    await clearPrivateShares('all')
    expect(under(PRIVATE)).toEqual([])
    expect(under(ROUTES).some(path => path.endsWith('/route.gpx'))).toBe(true)
  })

  it('keeps a fresh handoff and removes it once the receiver had a day', async () => {
    await share(true)
    await clearPrivateShares('expired')
    expect(under(PRIVATE).length).toBeGreaterThan(0)
    const later = Date.now() + DAY + 1000
    jest.spyOn(Date, 'now').mockReturnValue(later)
    await clearPrivateShares('expired')
    expect(under(PRIVATE)).toEqual([])
  })

  it('does not wait for an open share sheet when the owner changes', async () => {
    let close!: () => void
    mockShareSheet.mockImplementationOnce(() => new Promise<undefined>(resolve => { close = () => resolve(undefined) }))
    const sharing = share(true)
    await new Promise(resolve => setImmediate(resolve))
    expect(mockShareSheet).toHaveBeenCalledTimes(1)
    await clearPrivateShares('all')
    expect(under(PRIVATE)).toEqual([])
    close()
    await sharing
  })
})

it('ios: leaves no private copy after the share sheet', async () => {
  (Platform as { OS: string }).OS = 'ios'
  await expect(share(true)).resolves.toBe(true)
  expect(mockShareSheet.mock.calls[0][0]).toContain(PRIVATE)
  expect([...mockFiles.keys()]).toEqual([])
})

it('does not create the private folder just by looking', async () => {
  await clearPrivateShares('expired')
  expect(mockDirs.size).toBe(0)
})
