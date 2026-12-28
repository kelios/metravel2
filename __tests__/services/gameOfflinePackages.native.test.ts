import AsyncStorage from '@react-native-async-storage/async-storage'
import * as fs from 'expo-file-system/legacy'

import { parseGameActivityCard } from '@/components/games/gameActivity'
import { saveRoadGames } from '@/services/offline/gameOfflineAdapter.native'
import { collectTravelActivities } from '@/services/offline/gameOfflineSources.native'
import offlineAssets from '@/services/offline/offlineAssets.native'
import { getSavedTravelPhotoCount, offlineCatalog } from '@/services/offline/offlineCatalog'
import { buildArticleAssetSources, type ArticleOfflineSnapshot } from '@/services/offline/articleOfflineAdapter'
import { saveTravelOffline, readTravelOffline } from '@/services/offline/travelOfflineAdapter'
import { readOfflineGames } from '@/services/offline/useOfflineGames.native'
import type { Travel } from '@/types/types'
import { startGameFileAction, startGamePrintAction } from '@/utils/games/gameFileAction.native'
import { shareAsync } from '@/utils/fileTransfer'

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'))
jest.mock('@/services/offline/packageStore', () => jest.requireActual('@/services/offline/packageStore.ts'))
jest.mock('@/services/offline/gameOfflineSources.native', () => ({
  ...jest.requireActual('@/services/offline/gameOfflineSources.native'), collectTravelActivities: jest.fn(),
}))
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  makeDirectoryAsync: jest.fn(), getInfoAsync: jest.fn(), downloadAsync: jest.fn(), createDownloadResumable: jest.fn(),
  deleteAsync: jest.fn(() => Promise.resolve()), readAsStringAsync: jest.fn(),
}))
jest.mock('@/utils/fileTransfer', () => ({ isShareAvailable: async () => true, shareAsync: jest.fn() }))
jest.mock('@/utils/printAvailability', () => ({ isPrintAvailable: () => true }))
jest.mock('expo-print', () => ({ printAsync: jest.fn() }))

const travel = { id: 201, slug: 'castle', name: 'Замок', travel_image_thumb_url: 'https://metravel.by/cover.jpg' } as Travel
const deck = {
  ...parseGameActivityCard({ slug: 'walk', kind: 'deck', edition: 1, title: 'На прогулке' })!,
  legacyId: 'deck-one', origin: 'manifest' as const,
  payloadUrl: '/travel-games-media/v1/cards.json', printUrl: '/travel-games-media/v1/deck.pdf',
}
const payload = { schemaVersion: 1, id: 'deck-one', cards: [{ title: 'A', body: 'B' }, { title: 'C', body: 'D' }] }
// Actual 1×1 red pixel, encoded as lossless/lossy WebP by libwebp.
const smallWebp = Buffer.from('UklGRhwAAABXRUJQVlA4TA8AAAAvAAAAAAcQ/Y/+ByKi/wEA', 'base64');
const smallLossyWebp = Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoBAAEAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=', 'base64');
const smallAlphaWebp = Buffer.from('UklGRlgAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAAgFZQOCAwAAAA0AEAnQEqAQABAAFAJiWgAnS6AfgAA7AA/vLrf/zYFc1z7/f/0uD9Lg/S4P/SkAAA', 'base64');
const smallAnimatedWebp = Buffer.from('UklGRoQAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAAAAAAAAABBTk1GKAAAAAAAAAAAAAAAAAAAAGQAAAJWUDhMDwAAAC8AAAAABxD9j/4HIqL/AQBBTk1GKAAAAAAAAAAAAAAAAAAAAGQAAABWUDhMDwAAAC8AAAAAB9D/iP4HIqL/AQA=', 'base64');



beforeEach(async () => {
  jest.clearAllMocks()
  await AsyncStorage.clear()
  jest.mocked(fs.downloadAsync).mockResolvedValue({ status: 200 } as fs.FileSystemDownloadResult)
  jest.mocked(fs.createDownloadResumable).mockImplementation((url, destination) => ({
    downloadAsync: () => fs.downloadAsync(url, destination),
    cancelAsync: jest.fn(async () => undefined),
  }) as unknown as fs.DownloadResumable)
  jest.mocked(fs.getInfoAsync).mockImplementation(async uri => ({ exists: true, isDirectory: false, size: /\.(?:pdf|json)$/.test(uri) ? 64 : smallWebp.length }) as fs.FileInfo)
  jest.mocked(fs.readAsStringAsync).mockImplementation(async (uri, options) => {
    if (options?.encoding !== 'base64') return JSON.stringify(payload);
    const bytes = uri.endsWith('.pdf') ? Buffer.alloc(64) : smallWebp;
    if (uri.endsWith('.pdf')) {
      bytes.write('%PDF-1.7');
      bytes.write('%%EOF', 59);
    }
    const position = options.position ?? 0;
    return bytes.subarray(position, position + (options.length ?? bytes.length)).toString('base64');
  })
  jest.mocked(collectTravelActivities).mockResolvedValue([deck])
})

it.each([false, true])('persists playable content, preserves the edition and counts photos separately (photos %s)', async includePhotos => {
  const saved = await saveTravelOffline(travel, { pinned: true, includePhotos })
  expect(saved?.assetCount).toBe(includePhotos ? 3 : 2)
  expect(getSavedTravelPhotoCount(saved!)).toBe(includePhotos ? 1 : 0)
  expect(await readTravelOffline('castle')).toMatchObject({ activities_count: 1, activities: [
    { ...deck, printUrl: expect.stringMatching(/^file:.*\.pdf$/), payload },
  ] })
  expect(fs.readAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/\.json$/))
  await saveTravelOffline(travel)
  expect(collectTravelActivities).toHaveBeenCalledTimes(1)
  expect(await readOfflineGames(201)).toHaveLength(1)
  expect(await readOfflineGames(202)).toEqual([])
})

it('distinguishes a filtered or quiet article from an unsaved article', async () => {
  jest.mocked(collectTravelActivities).mockResolvedValueOnce([])
  await saveTravelOffline(travel, { pinned: true })
  expect(await readOfflineGames(201)).toBeNull()
  expect(await readOfflineGames(202)).toEqual([])
  expect(await readOfflineGames()).toEqual([])
})

it('reopens the standalone kit from the persisted catalog and shares and prints without downloading', async () => {
  const kit = await saveRoadGames([deck], 'В дорогу')
  expect(kit).toMatchObject({ type: 'game', route: '/games', assetCount: 2, pinned: true })
  jest.clearAllMocks()
  const [game] = await readOfflineGames(undefined, deck.id) ?? []
  expect(game.payload).toEqual(payload)
  await expect(startGameFileAction(game.printUrl!)).resolves.toBe(true)
  expect(shareAsync).toHaveBeenCalledWith(game.printUrl, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })
  await expect(startGamePrintAction(game.printUrl!)).resolves.toBe('printed')
  expect(fs.downloadAsync).not.toHaveBeenCalled()
  expect(fs.deleteAsync).not.toHaveBeenCalled()
  // The native removal journal confirms actual file absence after deletion.
  // Model only this operation's exact deleted files; unrelated paths retain
  // their ordinary fixture metadata. A resolved delete alone is not proof.
  const info = jest.mocked(fs.getInfoAsync).getMockImplementation()!
  const remove = jest.mocked(fs.deleteAsync).getMockImplementation()!
  const deleted = new Set<string>()
  jest.mocked(fs.deleteAsync).mockImplementation(async (uri, options) => {
    await remove(uri, options)
    deleted.add(uri)
  })
  jest.mocked(fs.getInfoAsync).mockImplementation((uri, options) =>
    deleted.has(uri) ? Promise.resolve({ exists: false, uri, isDirectory: false } as fs.FileInfo) : info(uri, options))
  try {
    await offlineCatalog.remove(kit.key)
    expect(fs.deleteAsync).toHaveBeenCalledWith(game.printUrl, { idempotent: true })
    expect(deleted.size).toBe(2)
    expect(fs.getInfoAsync).toHaveBeenLastCalledWith(expect.stringMatching(/\.(?:pdf|json)$/))
    expect(await fs.getInfoAsync(game.printUrl!)).toMatchObject({ exists: false })
    expect(await readOfflineGames()).toEqual([])
  } finally {
    jest.mocked(fs.deleteAsync).mockImplementation(remove)
    jest.mocked(fs.getInfoAsync).mockImplementation(info)
  }
})

it('removes a broken update but preserves the previous package', async () => {
  await saveTravelOffline(travel, { pinned: true })
  const original = await readOfflineGames(201) ?? []
  const defaultRead = jest.mocked(fs.readAsStringAsync).getMockImplementation()!;
  jest.mocked(fs.readAsStringAsync).mockImplementation((uri, options) => uri.endsWith('.json') ? Promise.resolve('{}') : defaultRead(uri, options));
  await expect(saveTravelOffline(travel, { pinned: true })).rejects.toThrow('Invalid walk')
  expect(await readOfflineGames(201)).toEqual(original)
  expect(fs.deleteAsync).toHaveBeenCalled()
  expect(fs.deleteAsync).not.toHaveBeenCalledWith(original[0].printUrl, expect.anything())
})

it('does not publish an empty PDF or hand a truncated copy to the share sheet', async () => {
  const file = { exists: true, isDirectory: false, size: 0 } as fs.FileInfo
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce(file)
  await expect(offlineAssets.download('game:road', [{ id: 'pdf', url: 'https://metravel.by/book.pdf' }]))
    .rejects.toThrow('OFFLINE_ASSET_WRITE_FAILED')
  expect(fs.deleteAsync).toHaveBeenCalled()
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce(file)
  await expect(startGameFileAction('file:///docs/offline-content/v1/assets/game%3Aroad/1-a/0.pdf')).resolves.toBe(false)
  expect(shareAsync).not.toHaveBeenCalled()
})

it('keeps suffixes with queries and rejects unrelated local files and traversal', async () => {
  const files = await offlineAssets.download('travel:201', ['A.PDF?q=1', 'B.JSON#part', 'C.txt'].map(id => ({ id, url: 'https://metravel.by/' + id })))
  expect(files.map(file => file.uri.split('.').pop())).toEqual(['pdf', 'json', 'img'])
  for (const uri of ['file:///private.pdf', files[0].uri.replace('0.pdf', '../private.pdf'), files[1].uri]) {
    await expect(startGameFileAction(uri)).resolves.toBe(false)
  }
  expect(shareAsync).not.toHaveBeenCalled()
})

it('cleans up a cancelled download and does not publish an incomplete package', async () => {
  const controller = new AbortController()
  jest.mocked(fs.downloadAsync).mockImplementationOnce(async () => {
    controller.abort()
    return { status: 200 } as fs.FileSystemDownloadResult
  })
  await expect(saveTravelOffline(travel, { pinned: true, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
  expect(fs.deleteAsync).toHaveBeenCalled()
  expect(await offlineCatalog.list()).toEqual([])
})


it('preserves the existing pinned snapshot when cancellation interrupts its update', async () => {
  await saveTravelOffline(travel, { pinned: true });
  const old = await readTravelOffline('castle');
  const controller = new AbortController();
  let began!: () => void;
  const started = new Promise<void>(resolve => { began = resolve; });
  let finish!: (value: undefined) => void;
  const cancelAsync = jest.fn(async () => { finish(undefined); });
  jest.mocked(fs.createDownloadResumable).mockReturnValueOnce({
    downloadAsync: () => { began(); return new Promise<undefined>(resolve => { finish = resolve; }); }, cancelAsync,
  } as unknown as fs.DownloadResumable);
  const pending = saveTravelOffline(travel, { pinned: true, signal: controller.signal, includePhotos: true });
  const result = pending.catch(error => error);
  await started;
  controller.abort();
  await expect(result).resolves.toMatchObject({ name: 'AbortError' });
  expect(cancelAsync).toHaveBeenCalledTimes(1);
  await expect(readTravelOffline('castle')).resolves.toEqual(old);
});

it('cancels the in-flight native transfer instead of waiting for all bytes (#4472)', async () => {
  const controller = new AbortController();
  let began!: () => void;
  const started = new Promise<void>(resolve => { began = resolve; });
  let finish!: (value: undefined) => void;
  const cancelAsync = jest.fn(async () => undefined);
  const downloadAsync = jest.fn(() => { began(); return new Promise<undefined>(resolve => { finish = resolve; }); });
  jest.mocked(fs.createDownloadResumable).mockReturnValueOnce({ downloadAsync, cancelAsync } as unknown as fs.DownloadResumable);
  const pending = offlineAssets.download('travel:201', [
    { id: 'first', url: 'https://metravel.by/first.jpg' },
    { id: 'second', url: 'https://metravel.by/second.jpg' },
  ], { signal: controller.signal });
  const result = pending.catch(error => error);
  await started;
  controller.abort();
  // Native cancellation only requests cancellation. Acknowledgement is not
  // completion of the writer; no directory cleanup until it settles.
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(fs.deleteAsync).not.toHaveBeenCalled();
  finish(undefined);
  await expect(result).resolves.toMatchObject({ name: 'AbortError' });
  expect(cancelAsync).toHaveBeenCalledTimes(1);
  expect(fs.createDownloadResumable).toHaveBeenCalledTimes(1);
  expect(fs.getInfoAsync).not.toHaveBeenCalled();
  expect(fs.deleteAsync).toHaveBeenCalledWith(expect.stringContaining('travel%3A201/'), { idempotent: true });
});


it('retries cancellation requested before the native task was registered (#4472)', async () => {
  jest.useFakeTimers();
  try {
    const controller = new AbortController();
    let began!: () => void;
    const started = new Promise<void>(resolve => { began = resolve; });
    let finish!: (value: undefined) => void;
    const cancelAsync = jest.fn(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => { finish(undefined); });
    jest.mocked(fs.createDownloadResumable).mockReturnValueOnce({
      downloadAsync: () => { began(); return new Promise<undefined>(resolve => { finish = resolve; }); },
      cancelAsync,
    } as unknown as fs.DownloadResumable);
    const pending = offlineAssets.download('travel:202', [{ id: 'first', url: 'https://metravel.by/first.jpg' }], { signal: controller.signal }).catch(error => error);
    await started;
    controller.abort();
    await jest.advanceTimersByTimeAsync(0);
    expect(fs.deleteAsync).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toMatchObject({ name: 'AbortError' });
    expect(cancelAsync).toHaveBeenCalledTimes(2);
    expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
  } finally { jest.useRealTimers(); }
});

it('quarantines an exceptional hung writer and defers deletion until actual settlement (#4472)', async () => {
  jest.useFakeTimers();
  try {
    const controller = new AbortController();
    let began!: () => void;
    const started = new Promise<void>(resolve => { began = resolve; });
    let finish!: (value: undefined) => void;
    const cancelAsync = jest.fn(async () => undefined);
    jest.mocked(fs.createDownloadResumable).mockReturnValueOnce({
      downloadAsync: () => { began(); return new Promise<undefined>(resolve => { finish = resolve; }); },
      cancelAsync,
    } as unknown as fs.DownloadResumable);
    const pending = offlineAssets.download('travel:203', [{ id: 'first', url: 'https://metravel.by/first.jpg' }], { signal: controller.signal }).catch(error => error);
    await started;
    controller.abort();
    await jest.advanceTimersByTimeAsync(10000);
    await expect(pending).resolves.toMatchObject({ name: 'AbortError', message: 'OFFLINE_CANCEL_SETTLEMENT_TIMEOUT' });
    expect(fs.deleteAsync).not.toHaveBeenCalled();
    const attempts = cancelAsync.mock.calls.length;
    expect(attempts).toBeLessThanOrEqual(101);
    await jest.advanceTimersByTimeAsync(1000);
    expect(cancelAsync).toHaveBeenCalledTimes(attempts);
    finish(undefined);
    await jest.advanceTimersByTimeAsync(0);
    expect(fs.deleteAsync).toHaveBeenCalledTimes(1);
    expect(fs.deleteAsync).toHaveBeenCalledWith(expect.stringContaining('travel%3A203/'), { idempotent: true });
  } finally { jest.useRealTimers(); }
});


it('passes article photo sources through the real native asset validator without downloading video (#4768)', async () => {
  const poster = 'https://metravel.by/gallery/poster.webp';
  const photo = 'https://metravel.by/gallery/photo.webp';
  const picture = 'https://metravel.by/gallery/picture.webp';
  const video = 'https://metravel.by/media/movie.mp4';
  const safeHtml = `<video src="${video}" poster="${poster}"><source src="https://metravel.by/media/movie.webm"><source src="https://metravel.by/media/play"></video><picture><source srcset="${picture} 600w"><img src="${photo}"></picture>`;
  const snapshot = { safeHtml } as ArticleOfflineSnapshot;
  jest.mocked(fs.downloadAsync).mockImplementation(async url => ({
    status: 200, headers: { 'content-type': url.includes('/media/') ? 'video/mp4' : 'image/webp' },
  }) as fs.FileSystemDownloadResult);
  const result = await offlineAssets.download('article:4768', buildArticleAssetSources(snapshot));
  expect(result.map(item => item.id).sort()).toEqual([poster, photo, picture].sort());
  expect(jest.mocked(fs.downloadAsync).mock.calls.map(([url]) => url).sort()).toEqual([poster, photo, picture].sort());
});

it('rejects HTML pretending to be a PDF and truncated WebP without replacing saved content (#4523)', async () => {
  await saveTravelOffline(travel, { pinned: true })
  const original = await readTravelOffline('castle')
  jest.mocked(fs.downloadAsync).mockResolvedValueOnce({
    uri: 'file:///docs/download', mimeType: null, status: 200, headers: { 'Content-Type': 'text/html' },
  })
  await expect(saveTravelOffline(travel, { pinned: true })).rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID')
  expect(await readTravelOffline('castle')).toEqual(original)
  jest.mocked(fs.downloadAsync).mockResolvedValueOnce({
    uri: 'file:///docs/download', mimeType: null, status: 200, headers: { 'content-type': 'image/webp', 'content-length': '128' },
  })
  await expect(offlineAssets.download('travel:201', [{ id: 'photo', url: 'https://metravel.by/photo.webp' }]))
    .rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID')
  expect(await readTravelOffline('castle')).toEqual(original)
})

it('rejects an incorrect magic signature even with a matching MIME (#4523)', async () => {
  jest.mocked(fs.downloadAsync).mockResolvedValueOnce({ uri: 'file:///docs/download', mimeType: null, status: 200, headers: { 'Content-Type': 'application/pdf' } })
  jest.mocked(fs.readAsStringAsync).mockResolvedValueOnce(Buffer.from('<html>bad proxy</html>').toString('base64'))
  await expect(offlineAssets.download('travel:201', [{ id: 'pdf', url: 'https://metravel.by/book.pdf' }]))
    .rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID')
})


it('does not accept an HTTP partial response as a complete file (#4523)', async () => {
  jest.mocked(fs.downloadAsync).mockResolvedValueOnce({
    uri: 'file:///docs/download', mimeType: null, status: 206, headers: { 'content-type': 'image/webp', 'content-length': '64', 'content-range': 'bytes 0-63/128' },
  })
  await expect(offlineAssets.download('travel:201', [{ id: 'photo', url: 'https://metravel.by/photo.webp' }]))
    .rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID')
})

const smallPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWOYNm3afwAGSgLC3tfsoQAAAABJRU5ErkJggg==', 'base64');
const smallGif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

// 1x1 AVIF and uncompressed TIFF encoded by sharp, plus a 24-bit BMP.
const smallAvif = Buffer.from('AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAACQAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAsbWRhdBIACgc4AAaQENBpMhcZQmMEwAA0AACQQMkcYUuNGtYQVLH7IA==', 'base64');
const smallTiff = Buffer.from('SUkqAAwAAAD/AAAADwAAAQMAAQAAAAEAAAABAQMAAQAAAAEAAAACAQMAAwAAANYAAAADAQMAAQAAAAEAAAAGAQMAAQAAAAIAAAARAQQAAQAAAAgAAAASAQMAAQAAAAEAAAAVAQMAAQAAAAMAAAAWAQMAAQAAAAABAAAXAQQAAQAAAAMAAAAaAQUAAQAAAMYAAAAbAQUAAQAAAM4AAAAcAQMAAQAAAAEAAAAoAQMAAQAAAAIAAABTAQMAAwAAANwAAAAAAAAAMzPLAAAACAAzM8sAAAAIAAgACAAIAAEAAQABAA==', 'base64');
const smallBmp = Buffer.from('424d3a0000000000000036000000280000000100000001000000010018000000000004000000000000000000000000000000000000000000ff00', 'hex');
const smallSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>');

function mockRaster(bytes: Buffer) {
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce({ exists: true, isDirectory: false, size: bytes.length } as fs.FileInfo);
  jest.mocked(fs.downloadAsync).mockResolvedValueOnce({ status: 200, headers: {} } as fs.FileSystemDownloadResult);
  jest.mocked(fs.readAsStringAsync).mockImplementation(async (_uri, options) => {
    const position = options?.position ?? 0;
    return bytes.subarray(position, position + (options?.length ?? bytes.length)).toString('base64');
  });
}

it.each([
  ['avif', Buffer.from('00000018667479706176696600000000617669666d696631', 'hex')],
  ['avif', smallAvif.subarray(0, -1)],
  ['bmp', Buffer.from('BM')],
  ['bmp', smallBmp.subarray(0, -1)],
  ['tiff', smallTiff.subarray(0, 4)],
  ['tiff', smallTiff.subarray(0, 100)],
  ['tiff', Buffer.from([77, 77, 0, 42])],
  ['svg', Buffer.from('<svg>')],
  ['svg', smallSvg.subarray(0, -1)],
  ['png', smallPng.subarray(0, 33)],
  ['png', smallPng.subarray(0, smallPng.length - 12)],
  ['png', Buffer.concat([smallPng.subarray(0, 33), smallPng.subarray(-12)])],
  ['jpg', Buffer.from([255, 216, 255, 224])],
  ['jpg', Buffer.concat([Buffer.from([255,216,255,224]), Buffer.alloc(4096)])],
  ['gif', smallGif.subarray(0, 13)],
  ['gif', smallGif.subarray(0, smallGif.length - 1)],
  ['webp', Buffer.from('524946460400000057454250', 'hex')],
  ['webp', Buffer.from([0x52, 0x49, 0x46, 0x46, 0x0c, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c, 0x00, 0x00, 0x00, 0x00])],
  ['webp', Buffer.from('5249464612000000574542505650384c050000002f0000000000', 'hex')],
  ['webp', smallWebp.subarray(0, smallWebp.length - 1)],
  ['webp', Buffer.from('524946461600000057454250565038580a00000000000000000000000000', 'hex')],
] as const)('rejects header-only/truncated %s with no content-length (#4523)', async (extension, bytes) => {
  mockRaster(bytes);
  await expect(offlineAssets.download('travel:201', [{ id: 'photo', url: 'https://metravel.by/photo.' + extension }]))
    .rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID');
  expect(fs.deleteAsync).toHaveBeenCalled();
  expect(jest.mocked(fs.readAsStringAsync).mock.calls.every(([, options]) => (options?.length ?? Infinity) <= 1024)).toBe(true);
});

it.each([['avif', smallAvif], ['bmp', smallBmp], ['tiff', smallTiff], ['svg', smallSvg], ['png', smallPng], ['gif', smallGif], ['webp', smallWebp], ['webp', smallLossyWebp], ['webp', smallAlphaWebp], ['webp', smallAnimatedWebp]] as const)('accepts a complete small %s fixture without requiring content-length', async (extension, bytes) => {
  mockRaster(bytes);
  await expect(offlineAssets.download('travel:201', [{ id: 'photo', url: 'https://metravel.by/photo.' + extension }]))
    .resolves.toEqual([expect.objectContaining({ id: 'photo', bytes: bytes.length })]);
});

it('does not replace a ready pinned package with a header-only raster update (#4523)', async () => {
  await saveTravelOffline(travel, { pinned: true, includePhotos: false });
  const original = await readTravelOffline('castle');
  const previousRead = jest.mocked(fs.readAsStringAsync).getMockImplementation()!;
  const bad = Buffer.alloc(smallWebp.length);
  bad.writeUInt32BE(0xffd8ffe0);
  jest.mocked(fs.readAsStringAsync).mockImplementation(async (uri, options) => {
    if (!uri.endsWith('.jpg')) return previousRead(uri, options);
    const position = options?.position ?? 0;
    return bad.subarray(position, position + (options?.length ?? bad.length)).toString('base64');
  });
  await expect(saveTravelOffline(travel, { pinned: true, includePhotos: true })).rejects.toThrow('OFFLINE_ASSET_CONTENT_INVALID');
  expect(await readTravelOffline('castle')).toEqual(original);
});
