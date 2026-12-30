import { Platform } from 'react-native'

let mockOwner: string | null = null
let mockGeneration = 0
let mockWriteMark = 0
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => mockGeneration, useAuthStore: { getState: () => ({ authReady: true, userId: mockOwner, isAuthenticated: mockOwner !== null }) } }))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockWriteMark }))

import { downloadTravelRouteFile } from '@/utils/travelRouteDownload'
import { ANDROID_ROUTE_SHARE_RETENTION_MS } from '@/utils/routeExport/routeFilePolicy'

jest.mock('@/api/travelRoutes', () => ({
  downloadTravelRouteFileBlob: jest.fn(),
}))
// #1496: тот же модуль обслуживает исходный файл маршрута поездки.
jest.mock('@/api/plannedTripRoutes', () => ({
  downloadPlannedTripRouteFileBlob: jest.fn(),
}))
jest.mock('@/api/client', () => ({ apiClient: { download: jest.fn() } }))
jest.mock('@/utils/downloadUrlOnWeb', () => ({
  downloadBlobOnWeb: jest.fn(),
}))
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  EncodingType: { Base64: 'base64' },
  makeDirectoryAsync: jest.fn().mockResolvedValue(undefined),
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true, isDirectory: true, modificationTime: Date.now() / 1000 }),
  readDirectoryAsync: jest.fn().mockResolvedValue([]),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
}))
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}))

const { downloadTravelRouteFileBlob } = require('@/api/travelRoutes')
const { downloadBlobOnWeb } = require('@/utils/downloadUrlOnWeb')
const FileSystem = require('expo-file-system/legacy')
const Sharing = require('expo-sharing')

describe('downloadTravelRouteFile (Android-bug 96 regression)', () => {
  const file = { id: 7, ext: 'gpx', original_name: 'route.gpx' }
  const originalOS = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
    downloadTravelRouteFileBlob.mockResolvedValue({
      text: '<gpx/>',
      contentType: 'application/gpx+xml',
      filename: 'route.gpx',
    })
  })

  afterEach(() => {
    ;(Platform as { OS: string }).OS = originalOS
  })

  it('web: downloads via Blob helper, never touches FileSystem/Sharing', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    downloadBlobOnWeb.mockReturnValue(true)

    const started = await downloadTravelRouteFile(123, file)

    expect(downloadTravelRouteFileBlob).toHaveBeenCalledWith(123, 7)
    expect(downloadBlobOnWeb).toHaveBeenCalledTimes(1)
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled()
    expect(Sharing.shareAsync).not.toHaveBeenCalled()
    expect(started).toBe(true)
  })

  it('android: writes to cache + shares natively — no Blob, no external URL', async () => {
    ;(Platform as { OS: string }).OS = 'android'
    Sharing.isAvailableAsync.mockResolvedValue(true)

    const started = await downloadTravelRouteFile(123, file)

    // авторизованный download через apiClient (Token), затем нативное сохранение
    expect(downloadTravelRouteFileBlob).toHaveBeenCalledWith(123, 7)
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/route\.gpx$/), '<gpx/>')
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/route\.gpx$/),
      expect.objectContaining({ mimeType: 'application/gpx+xml' }),
    )
    expect(downloadBlobOnWeb).not.toHaveBeenCalled()
    expect(started).toBe(true)
  })

  it.each(['web', 'android', 'ios'])('%s: preserves the original through the travel API adapter', async os => {
    ;(Platform as { OS: string }).OS = os
    const routes = jest.requireActual<typeof import('@/api/travelRoutes')>('@/api/travelRoutes')
    const { apiClient } = jest.requireMock('@/api/client')
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x67, 0x70, 0x78, 0x2f, 0x3e])
    const blob = Object.assign(new Blob([bytes]), { text: async () => '<gpx/>' })
    apiClient.download.mockResolvedValueOnce({
      blob, bytes: os === 'web' ? undefined : bytes.buffer, filename: 'Łódź.gpx',
    })
    downloadTravelRouteFileBlob.mockImplementationOnce(routes.downloadTravelRouteFileBlob)
    downloadBlobOnWeb.mockReturnValue(true)
    Sharing.isAvailableAsync.mockResolvedValue(true)

    await expect(downloadTravelRouteFile(123, file)).resolves.toBe(true)
    expect(apiClient.download).toHaveBeenCalledTimes(1)
    await expect(downloadTravelRouteFileBlob.mock.results[0].value).resolves.toMatchObject({ text: '<gpx/>' })
    if (os === 'web') {
      expect(downloadBlobOnWeb.mock.calls[0][0]).toBe(blob)
      expect(downloadBlobOnWeb.mock.calls[0][1]).toBe('Łódź.gpx')
    } else {
      const uri = Sharing.shareAsync.mock.calls[0][0]
      expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
        uri, btoa(String.fromCharCode(...bytes)), { encoding: 'base64' },
      )
    }
  })

  it('android: returns false when Sharing is unavailable', async () => {
    ;(Platform as { OS: string }).OS = 'ios'
    Sharing.isAvailableAsync.mockResolvedValue(false)

    const started = await downloadTravelRouteFile(123, file)

    expect(started).toBe(false)
    expect(Sharing.shareAsync).not.toHaveBeenCalled()
  })
})

// #1496 — исходный файл маршрута запланированной поездки идёт тем же путём
// сохранения (web: Blob, native: cache + share), но берёт байты из хранилища
// поездки, а не путешествия.
describe('downloadPlannedTripRouteFile (#1496)', () => {
  const file = { id: 42, ext: 'gpx', original_name: 'tatry.gpx' }
  const originalOS = Platform.OS
  const { downloadPlannedTripRouteFileBlob } = require('@/api/plannedTripRoutes')
  const { downloadPlannedTripRouteFile } = require('@/utils/travelRouteDownload')

  beforeEach(() => {
    jest.clearAllMocks()
    downloadPlannedTripRouteFileBlob.mockResolvedValue({
      text: '<gpx/>',
      contentType: 'application/gpx+xml',
      filename: 'tatry.gpx',
    })
  })

  afterEach(() => {
    ;(Platform as { OS: string }).OS = originalOS
  })

  it('web: тянет байты из хранилища поездки и сохраняет их как есть', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    downloadBlobOnWeb.mockReturnValue(true)

    await expect(downloadPlannedTripRouteFile(7, file)).resolves.toBe(true)

    expect(downloadPlannedTripRouteFileBlob).toHaveBeenCalledWith(7, 42)
    expect(downloadTravelRouteFileBlob).not.toHaveBeenCalled()
    expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob), 'tatry.gpx')
  })

  it('web: сохраняет BOM и исходные байты без decode/encode', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    downloadBlobOnWeb.mockReturnValue(true)
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x67, 0x70, 0x78, 0x2f, 0x3e])
    const originalBlob = new Blob([bytes])
    downloadPlannedTripRouteFileBlob.mockResolvedValue({
      text: '<gpx/>',
      blob: originalBlob,
      filename: 'tatry.gpx',
    })

    await downloadPlannedTripRouteFile(7, file)

    // Тот же объект означает, что путь не декодировал и не пересобирал bytes.
    expect(downloadBlobOnWeb).toHaveBeenCalledWith(originalBlob, 'tatry.gpx')
  })

  it('native: пишет в cache и отдаёт системному share-листу', async () => {
    ;(Platform as { OS: string }).OS = 'android'
    Sharing.isAvailableAsync.mockResolvedValue(true)

    await expect(downloadPlannedTripRouteFile(7, file)).resolves.toBe(true)

    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/tatry\.gpx$/), '<gpx/>')
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/tatry\.gpx$/),
      expect.objectContaining({ mimeType: 'application/gpx+xml' }),
    )
  })

  it('native: пишет исходные байты как base64, не перекодируя текст', async () => {
    ;(Platform as { OS: string }).OS = 'android'
    Sharing.isAvailableAsync.mockResolvedValue(true)
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x3c, 0x67, 0x70, 0x78, 0x2f, 0x3e])
    downloadPlannedTripRouteFileBlob.mockResolvedValue({
      text: '<gpx/>',
      bytes: bytes.buffer,
      filename: 'tatry.gpx',
    })

    await downloadPlannedTripRouteFile(7, file)

    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^file:\/\/\/cache\/metravel-route-share-v1\/metravel-route-[a-f0-9-]+\/tatry\.gpx$/),
      btoa(binary),
      { encoding: 'base64' },
    )
  })

  it('падает на имя из метаданных, когда сервер не прислал filename', async () => {
    ;(Platform as { OS: string }).OS = 'web'
    downloadBlobOnWeb.mockReturnValue(true)
    downloadPlannedTripRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })

    await downloadPlannedTripRouteFile(7, { id: 42, ext: null, original_name: null })

    expect(downloadBlobOnWeb).toHaveBeenCalledWith(expect.any(Blob), 'route-42.gpx')
  })
})


it('Android serializes native share sheets, preserves each same-name Unicode original, and retains content URIs after chooser return', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'android'
  jest.clearAllMocks()
  Sharing.isAvailableAsync.mockResolvedValue(true)
  const name = 'Łódź Україна Беларусь.gpx'
  downloadTravelRouteFileBlob.mockResolvedValueOnce({ text: '<gpx>first</gpx>', filename: name })
    .mockResolvedValueOnce({ text: '<gpx>second</gpx>', filename: name })
  let firstEntered!: () => void, secondEntered!: () => void, releaseFirst!: () => void, releaseSecond!: () => void
  const firstStarted = new Promise<void>(resolve => { firstEntered = resolve })
  const secondStarted = new Promise<void>(resolve => { secondEntered = resolve })
  Sharing.shareAsync.mockImplementationOnce(() => new Promise<void>(resolve => { releaseFirst = resolve; firstEntered() }))
    .mockImplementationOnce(() => new Promise<void>(resolve => { releaseSecond = resolve; secondEntered() }))
  try {
    const a = downloadTravelRouteFile(11, { id: 1 }), b = downloadTravelRouteFile(12, { id: 2 })
    await firstStarted
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1)
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
    releaseFirst(); await a; await secondStarted
    const writes = FileSystem.writeAsStringAsync.mock.calls.filter(([uri]: [string]) => !uri.endsWith('.handoff'))
    const uris = writes.map(([uri]: [string]) => uri)
    expect(new Set(uris).size).toBe(2)
    expect(uris.every((uri: string) => uri.startsWith('file:///cache/metravel-route-share-v1/metravel-route-') && decodeURIComponent(uri.split('/').pop()!) === name)).toBe(true)
    expect(writes.map(([, body]: [string, string]) => body)).toEqual(['<gpx>first</gpx>', '<gpx>second</gpx>'])
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
    releaseSecond(); await b
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
    expect(FileSystem.writeAsStringAsync.mock.calls.filter(([uri]: [string]) => uri.endsWith('.handoff'))).toHaveLength(2)
  } finally { releaseFirst?.(); releaseSecond?.(); Sharing.shareAsync.mockReset(); (Platform as { OS: string }).OS = previous }
})

it('iOS traversal metadata is neutralized and rejected share cleans its own directory only', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'ios'
  jest.clearAllMocks()
  Sharing.isAvailableAsync.mockResolvedValue(true)
  downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>', filename: '../other\\%2Fname.gpx' })
  Sharing.shareAsync.mockRejectedValueOnce(Error('cancelled'))
  try {
    await expect(downloadTravelRouteFile(11, { id: 1 })).rejects.toThrow('cancelled')
    const [uri] = FileSystem.writeAsStringAsync.mock.calls[0]
    const directory = FileSystem.makeDirectoryAsync.mock.calls[0][0]
    expect(uri).toBe(directory + encodeURIComponent('-other-%2Fname.gpx'))
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(directory, { idempotent: true })
  } finally { (Platform as { OS: string }).OS = previous }
})

it('Android stale maintenance deletes only confirmed owned expired directories, retaining recent and foreign entries', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'android'
  jest.clearAllMocks()
  const root = 'file:///cache/metravel-route-share-v1/'
  const expired = 'metravel-route-00000000-0000-0000-0000-000000000001'
  const recent = 'metravel-route-00000000-0000-0000-0000-000000000002'
  const uncertain = 'metravel-route-00000000-0000-0000-0000-000000000003'
  FileSystem.readDirectoryAsync.mockResolvedValueOnce([expired, recent, uncertain, 'foreign.gpx', '../unowned'])
  FileSystem.getInfoAsync.mockImplementation(async (uri: string) => ({ exists: !(uri.includes(uncertain) && uri.endsWith('.handoff')),
    isDirectory: !uri.endsWith('.handoff'),
    modificationTime: (Date.now() - (uri.includes(expired) || uri.includes(uncertain) ? ANDROID_ROUTE_SHARE_RETENTION_MS + 1000 : 1000)) / 1000,
  }))
  Sharing.isAvailableAsync.mockResolvedValue(true)
  Sharing.shareAsync.mockResolvedValueOnce(undefined)
  downloadTravelRouteFileBlob.mockResolvedValueOnce({ text: '<gpx/>', filename: 'fixture.gpx' })
  try {
    await expect(downloadTravelRouteFile(11, { id: 1 })).resolves.toBe(true)
    expect(FileSystem.deleteAsync.mock.calls).toEqual([[root + expired + '/', { idempotent: true }]])
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(root + uncertain + '/.handoff', '')
    expect(FileSystem.getInfoAsync.mock.calls.some(([uri]: [string]) => uri.includes('foreign.gpx') || uri.includes('unowned'))).toBe(false)
  } finally {
    FileSystem.getInfoAsync.mockResolvedValue({ exists: true, isDirectory: true, modificationTime: Date.now() / 1000 });
    (Platform as { OS: string }).OS = previous
  }
})

it('Android refuses a new handoff rather than deleting 32 still-recent content URIs; rejected dispatch is retained', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'android'
  jest.clearAllMocks()
  FileSystem.readDirectoryAsync.mockResolvedValueOnce(Array.from({ length: 32 }, (_, i) => `metravel-route-00000000-0000-0000-0000-${String(i).padStart(12, '0')}`))
  Sharing.isAvailableAsync.mockResolvedValue(true)
  try {
    await expect(downloadTravelRouteFile(11, { id: 1 })).resolves.toBe(false)
    expect(Sharing.shareAsync).not.toHaveBeenCalled()
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
    Sharing.shareAsync.mockRejectedValueOnce(Error('ambiguous'))
    await expect(downloadTravelRouteFile(11, { id: 1 })).rejects.toThrow('ambiguous')
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
    expect(FileSystem.writeAsStringAsync.mock.calls.some(([uri]: [string]) => uri.endsWith('.handoff'))).toBe(true)
  } finally { (Platform as { OS: string }).OS = previous }
})


it('Android retires queued private trip bytes if the initiating auth session is replaced before the chooser', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'android'
  jest.clearAllMocks(); mockOwner = 'owner-a'; mockGeneration++; mockWriteMark++
  Sharing.isAvailableAsync.mockResolvedValue(true)
  const { downloadPlannedTripRouteFileBlob } = require('@/api/plannedTripRoutes')
  const { downloadPlannedTripRouteFile } = require('@/utils/travelRouteDownload')
  downloadPlannedTripRouteFileBlob.mockResolvedValueOnce({ text: '<gpx>first</gpx>', filename: 'first.gpx' })
  let firstEntered!: () => void, releaseFirst!: () => void, secondFetched!: () => void
  const firstStarted = new Promise<void>(resolve => { firstEntered = resolve })
  const secondRead = new Promise<void>(resolve => { secondFetched = resolve })
  downloadPlannedTripRouteFileBlob.mockImplementationOnce(async () => { secondFetched(); return { text: '<gpx>private</gpx>', filename: 'private.gpx' } })
  Sharing.shareAsync.mockImplementationOnce(() => new Promise<void>(resolve => { releaseFirst = resolve; firstEntered() }))
  try {
    const first = downloadPlannedTripRouteFile(11, { id: 1 })
    await firstStarted
    const second = downloadPlannedTripRouteFile(11, { id: 2 })
    await secondRead; await Promise.resolve()
    mockOwner = 'owner-b'; mockGeneration++; mockWriteMark++
    releaseFirst(); await expect(first).resolves.toBe(true)
    await expect(second).resolves.toBe(false)
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1)
    expect(FileSystem.writeAsStringAsync.mock.calls.some(([, body]: [string, string]) => body.includes('private'))).toBe(false)
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled()
  } finally { releaseFirst?.(); mockOwner = null; mockGeneration++; mockWriteMark++; (Platform as { OS: string }).OS = previous }
})

it('same-owner session mark replacement during file write cleans only the unshared directory', async () => {
  const previous = Platform.OS
  ;(Platform as { OS: string }).OS = 'android'
  jest.clearAllMocks(); mockOwner = 'owner-a'; mockGeneration++; mockWriteMark++
  Sharing.isAvailableAsync.mockResolvedValue(true)
  downloadTravelRouteFileBlob.mockResolvedValueOnce({ text: '<gpx>fixture</gpx>', filename: 'fixture.gpx' })
  let entered!: () => void, release!: () => void
  const writing = new Promise<void>(resolve => { entered = resolve })
  FileSystem.writeAsStringAsync.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; entered() }))
  try {
    const operation = downloadTravelRouteFile(11, { id: 1 })
    await writing
    mockWriteMark++
    release(); await expect(operation).resolves.toBe(false)
    expect(Sharing.shareAsync).not.toHaveBeenCalled()
    expect(FileSystem.deleteAsync.mock.calls).toEqual([[FileSystem.makeDirectoryAsync.mock.calls[0][0], { idempotent: true }]])
  } finally { release?.(); mockOwner = null; mockGeneration++; mockWriteMark++; (Platform as { OS: string }).OS = previous }
})
