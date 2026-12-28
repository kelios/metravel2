import * as FileSystem from 'expo-file-system/legacy';
import { hasAdditionalImageStructure } from './offlineImageStructure';
import { ownedRemovalAssets } from './offlineRemovalJournal.native';
import type { OfflineAssetStore } from './offlineAssets.types';
import { protectNativeOfflineAssetGeneration } from './nativeOfflineAssetActivity';
export { finishNativeOfflineStartupSweep } from './nativeOfflineAssetActivity';

const ROOT = `${FileSystem.documentDirectory ?? ''}offline-content/v1/assets/`;

const extensionForUrl = (url: string): string => {
  const pathname = url.split('?')[0].split('#')[0];
  const match = pathname.match(/\.(jpe?g|png|webp|gif|avif|pdf|json)$/i);
  return match ? `.${match[1].toLowerCase()}` : '.img';
};

class ZeroFilledContent extends Error {}
const isZeroFilled = (data: string) => {
  for (let i = 0; i < data.length; i++) if (data.charCodeAt(i) !== 0) return false;
  return data.length > 0;
};

const invalidContent = () => new Error('OFFLINE_ASSET_CONTENT_INVALID');

const header = (headers: Record<string, string> | undefined, name: string) =>
  Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1]?.trim() ?? '';

async function validateAssetContent(uri: string, size: number, response?: FileSystem.FileSystemDownloadResult) {
  const ext = uri.split('.').pop()?.toLowerCase();
  const kind = ext === 'pdf' ? 'pdf' : ext === 'json' ? 'json' : 'image';
  const mime = header(response?.headers, 'content-type').split(';')[0].trim().toLowerCase();
  const encoding = header(response?.headers, 'content-encoding').toLowerCase();
  const length = header(response?.headers, 'content-length');
  // Offline sources request complete files, never a Range. A partial HTTP
  // response cannot represent a valid complete generation.
  if (response?.status === 206) throw invalidContent();
  // A compressed transfer describes wire bytes, not the decoded file.
  if ((!encoding || encoding === 'identity') && /^\d+$/.test(length)
      && Number.isSafeInteger(Number(length)) && Number(length) !== size) throw invalidContent();
  if (mime && mime !== 'application/octet-stream' && mime !== 'binary/octet-stream') {
    const matches = kind === 'pdf' ? mime === 'application/pdf'
      : kind === 'json' ? mime === 'application/json' || mime.endsWith('+json')
        : mime.startsWith('image/');
    if (!matches) throw invalidContent();
  }

  if (kind === 'json') {
    // Game payloads are subsequently parsed and validated against their exact
    // activity schema. Check for malformed transfer content at this boundary.
    const raw = await FileSystem.readAsStringAsync(uri).catch(() => { throw invalidContent(); });
    if (!response && raw.length === size && isZeroFilled(raw)) throw new ZeroFilledContent();
    try { JSON.parse(raw); }
    catch { throw invalidContent(); }
    return;
  }
  const read = async (position: number, length: number) => {
    try {
      const bytes = atob(await FileSystem.readAsStringAsync(uri, { encoding: 'base64', position, length }));
      if (bytes.length !== length) throw invalidContent();
      return bytes;
    } catch { throw invalidContent(); }
  };
  const prefix = await read(0, Math.min(1024, size));
  // A full read of the expected header returned only zero bytes. Short or
  // rejected reads above are inconclusive and cannot invalidate a ready copy.
  if (!response && isZeroFilled(prefix)) throw new ZeroFilledContent();
  const tail = async (length: number) => size <= prefix.length
    ? prefix.slice(-length)
    : read(size - length, length);
  if (kind === 'pdf') {
    // Many readers accept a short prefix before the PDF header and trailing
    // whitespace after the EOF marker. Bound reads even for large PDFs.
    if (!/%PDF-\d\.\d/.test(prefix)) throw invalidContent();
    const ending = await tail(Math.min(1024, size));
    if (!ending.includes('%%EOF')) throw invalidContent();
    return;
  }
  if (prefix.startsWith('RIFF') && prefix.slice(8, 12) === 'WEBP') {
    const uint32LE = (bytes: string, offset: number) => bytes.charCodeAt(offset)
      + bytes.charCodeAt(offset + 1) * 256 + bytes.charCodeAt(offset + 2) * 65536
      + bytes.charCodeAt(offset + 3) * 16777216;
    const end = uint32LE(prefix, 4) + 8;
    if (size < 20 || end < 20 || end > size) throw invalidContent();

    // Read only individual chunk headers and short format signatures, not
    // image payloads. RIFF pads odd chunk lengths to an even byte boundary.
    const peek = (position: number, length: number) => position + length <= prefix.length
      ? Promise.resolve(prefix.slice(position, position + length))
      : read(position, length);
    const chunkAt = async (position: number, limit: number) => {
      if (position + 8 > limit) throw invalidContent();
      const chunk = await peek(position, 8);
      const length = uint32LE(chunk, 4);
      const data = position + 8;
      const next = data + length + (length % 2);
      if (next > limit) throw invalidContent();
      return { kind: chunk.slice(0, 4), length, data, next };
    };
    type Chunk = Awaited<ReturnType<typeof chunkAt>>;
    const hasImageSignature = async (chunk: Chunk): Promise<boolean> => {
      if (chunk.kind === 'VP8 ') {
        if (chunk.length <= 10) throw invalidContent();
        const header = await peek(chunk.data, 10);
        if (header.slice(3, 6) !== '\x9d\x01\x2a'
          || (header.charCodeAt(6) + (header.charCodeAt(7) & 0x3f) * 256) === 0
          || (header.charCodeAt(8) + (header.charCodeAt(9) & 0x3f) * 256) === 0) throw invalidContent();
        return true;
      }
      if (chunk.kind === 'VP8L') {
        if (chunk.length <= 5 || await peek(chunk.data, 1) !== '/') throw invalidContent();
        return true;
      }
      return false;
    };

    let position = 12;
    let extended = false;
    let animated = false;
    // Bound header probes even if an attacker sends thousands of tiny
    // ancillary chunks. Standard/extended/animated WebP need image data,
    // not just a plausible RIFF or VP8X container header.
    for (let count = 0; count < 64 && position < end; count += 1) {
      const chunk = await chunkAt(position, end);
      if (chunk.kind === 'VP8X') {
        if (position !== 12 || chunk.length !== 10) throw invalidContent();
        const flags = await peek(chunk.data, 10);
        if ((flags.charCodeAt(0) & 0xc1) !== 0 || flags.slice(1, 4) !== '\x00\x00\x00') throw invalidContent();
        extended = true;
        animated = (flags.charCodeAt(0) & 0x02) !== 0;
      } else if (await hasImageSignature(chunk)) {
        return;
      } else if (chunk.kind === 'ANMF' && extended && animated) {
        // At least the first animation frame must contain a complete image
        // chunk (an optional ALPH chunk may precede VP8).
        const frameEnd = chunk.data + chunk.length;
        let framePosition = chunk.data + 16;
        for (let child = 0; child < 2; child++) {
          const image = await chunkAt(framePosition, frameEnd);
          if (await hasImageSignature(image)) return;
          if (image.kind !== 'ALPH') throw invalidContent();
          framePosition = image.next;
        }
        throw invalidContent();
      } else if (!extended) {
        throw invalidContent();
      }
      position = chunk.next;
    }
    throw invalidContent();
  }
  // Header-only bytes are not a complete raster. These are bounded structure
  // checks, not full decoding or a cryptographic integrity guarantee.
  if (prefix.startsWith('\x89PNG\r\n\x1a\n')) {
    const pngEnd = '\x00\x00\x00\x00IEND\xaeB\x60\x82';
    // PNG signature, complete 13-byte IHDR, at least one nonempty IDAT and
    // canonical IEND frame require >= 58 bytes.
    if (size < 58 || prefix.slice(8, 16) !== '\x00\x00\x00\x0dIHDR'
      || prefix.slice(16, 20) === '\x00\x00\x00\x00'
      || prefix.slice(20, 24) === '\x00\x00\x00\x00'
      || await tail(12) !== pngEnd) throw invalidContent();
    // For a small image already loaded in full, validate chunk boundaries
    // and presence of image data. Large files keep bounded prefix/tail reads.
    if (size <= prefix.length) {
      let position = 8;
      let hasData = false;
      while (position + 12 <= size) {
        const length = prefix.charCodeAt(position) * 16777216 + prefix.charCodeAt(position + 1) * 65536
          + prefix.charCodeAt(position + 2) * 256 + prefix.charCodeAt(position + 3);
        const type = prefix.slice(position + 4, position + 8);
        const next = position + 12 + length;
        if (next > size) throw invalidContent();
        if (type === 'IDAT' && length > 0) hasData = true;
        if (type === 'IEND' && (next !== size || length !== 0)) throw invalidContent();
        position = next;
      }
      if (!hasData || position !== size) throw invalidContent();
    }
    return;
  }
  if (prefix.startsWith('\xff\xd8\xff')) {
    if (size < 16 || await tail(2) !== '\xff\xd9') throw invalidContent();
    return;
  }
  if (prefix.startsWith('GIF87a') || prefix.startsWith('GIF89a')) {
    // Logical screen dimensions must be positive, and the optional global
    // color table must fit before the first image/extension block.
    if (size < 26 || prefix.slice(6, 8) === '\x00\x00'
      || prefix.slice(8, 10) === '\x00\x00' || await tail(1) !== ';') throw invalidContent();
    const flags = prefix.charCodeAt(10);
    const firstBlock = 13 + ((flags & 0x80) ? 3 * 2 ** ((flags & 7) + 1) : 0);
    if (!['!', ','].includes(prefix.charAt(firstBlock))) throw invalidContent();
    return;
  }
  if (!await hasAdditionalImageStructure(prefix, size, read)) throw invalidContent();
}

// Only generated game/travel files can reach the share and print APIs.
export function isOfflineGamePdf(uri: string): boolean {
  return Boolean(FileSystem.documentDirectory) && uri.startsWith(ROOT)
    && /^(?:game|travel)%3A[a-zA-Z0-9_-]+\/\d+-[a-z0-9]+\/\d+\.pdf$/.test(uri.slice(ROOT.length));
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (!signal?.aborted) return;
  throw Object.assign(new Error('OFFLINE_OPERATION_ABORTED'), { name: 'AbortError' });
};

// The Expo legacy cancellation API requests native cancellation but does not
// await the writer. Retry after a possible no-op before native registration.
const CANCEL_RETRY_MS = 100;
const CANCEL_SETTLEMENT_TIMEOUT_MS = 10000;

const downloadAsset = async (
  url: string,
  destination: string,
  signal: AbortSignal | undefined,
  deferCleanup: (settlement: Promise<void>) => void,
) => {
  if (!signal) return FileSystem.downloadAsync(url, destination);
  throwIfAborted(signal);
  const task = FileSystem.createDownloadResumable(url, destination);
  let settled = false;
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let watchdogTimer: ReturnType<typeof setTimeout> | undefined;
  let rejectWatchdog: (reason: Error) => void = () => undefined;
  const timeoutError = Object.assign(new Error('OFFLINE_CANCEL_SETTLEMENT_TIMEOUT'), { name: 'AbortError' });
  const watchdog = new Promise<never>((_resolve, reject) => { rejectWatchdog = reject; });
  const download = task.downloadAsync();
  const settlement = download.then(() => { settled = true; }, () => { settled = true; });
  const cancel = async () => {
    if (settled || stopped) return;
    try {
      await task.cancelAsync();
    } catch {
      // Registration can race the first request. Try again while unsettled.
    }
    if (!settled && !stopped) retryTimer = setTimeout(() => { void cancel(); }, CANCEL_RETRY_MS);
  };
  const abort = () => {
    void cancel();
    watchdogTimer = setTimeout(() => {
      if (settled) return;
      // Exceptional SDK hang: return cancellation, but quarantine this unique
      // unpublished generation until the native writer actually settles.
      deferCleanup(settlement);
      rejectWatchdog(timeoutError);
    }, CANCEL_SETTLEMENT_TIMEOUT_MS);
  };
  signal.addEventListener('abort', abort, { once: true });
  // A native call can be queued before registration; also catch abortion
  // during the synchronous launch of the task.
  if (signal.aborted) abort();
  try {
    const result = await Promise.race([download, watchdog]);
    throwIfAborted(signal);
    return result;
  } catch (error) {
    if (error === timeoutError) throw error;
    throwIfAborted(signal);
    throw error;
  } finally {
    stopped = true;
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    if (watchdogTimer !== undefined) clearTimeout(watchdogTimer);
    signal.removeEventListener('abort', abort);
  }
};

const offlineAssets: OfflineAssetStore = {
  async verifyStored(packageKey, assets) {
    const owned = ownedRemovalAssets(packageKey, assets);
    if (owned.length !== assets.length || new Set(owned.map(asset => asset.uri)).size !== assets.length
      || owned.some(asset => asset.bytes <= 0)) return 'unknown';
    try {
      for (const { uri, bytes } of owned) {
        const info = await FileSystem.getInfoAsync(uri);
        if (info.exists === false) return 'corrupt';
        if (info.exists !== true || info.isDirectory !== false || !Number.isSafeInteger(info.size)
          || info.size < 0 || info.size > bytes) return 'unknown';
        if (info.size < bytes) return 'corrupt';
        await validateAssetContent(uri, bytes);
      }
      return 'verified';
    } catch (error) {
      return error instanceof ZeroFilledContent ? 'corrupt' : 'unknown';
    }
  },
  async download(packageKey, sources, options = {}) {
    if (!sources.length) return [];
    const directory = `${ROOT}${encodeURIComponent(packageKey)}/${Date.now()}-${Math.random().toString(36).slice(2)}/`;
    protectNativeOfflineAssetGeneration(directory);
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });

    let cleanupDeferred = false;
    const deferCleanup = (settlement: Promise<void>) => {
      cleanupDeferred = true;
      void settlement.then(() => FileSystem.deleteAsync(directory, { idempotent: true })).catch(() => undefined);
    };
    try {
      const assets = [];
      options.onProgress?.(0, sources.length);
      for (let index = 0; index < sources.length; index += 1) {
        throwIfAborted(options.signal);
        const source = sources[index];
        const destination = `${directory}${index}${extensionForUrl(source.url)}`;
        const result = await downloadAsset(source.url, destination, options.signal, deferCleanup);
        if (!result || result.status < 200 || result.status >= 300) {
          throw new Error('OFFLINE_ASSET_DOWNLOAD_FAILED');
        }
        const info = await FileSystem.getInfoAsync(destination);
        if (!info.exists || info.isDirectory || !Number.isSafeInteger(info.size) || info.size <= 0) throw new Error('OFFLINE_ASSET_WRITE_FAILED');
        await validateAssetContent(destination, info.size, result);
        throwIfAborted(options.signal);
        assets.push({
          id: source.id,
          uri: destination,
          bytes: typeof info.size === 'number' ? info.size : 0,
        });
        options.onProgress?.(index + 1, sources.length);
      }
      throwIfAborted(options.signal);
      return assets;
    } catch (error) {
      if (!cleanupDeferred) await FileSystem.deleteAsync(directory, { idempotent: true }).catch(() => undefined);
      throw error;
    }
  },

  async remove(assets) {
    const ownedAssets = assets
      .filter((asset) => asset.uri.startsWith(FileSystem.documentDirectory ?? 'file://'))
    await Promise.all(ownedAssets
      .map((asset) => FileSystem.deleteAsync(asset.uri, { idempotent: true }).catch(() => undefined)));
    const directories = new Set(ownedAssets.map((asset) => asset.uri.replace(/[^/]+$/, '')));
    await Promise.all(Array.from(directories, (directory) =>
      FileSystem.deleteAsync(directory, { idempotent: true }).catch(() => undefined)));
  },
};

export default offlineAssets;
