import type { DocumentPickerAsset } from 'expo-document-picker';
import type { TravelRouteFile, TravelRouteUploadInput } from '@/types/travelRoutes';
import { summarizeRouteAttachment } from '@/utils/routeFileParser';
import { inspectCacheEntry, readUriAsText } from '@/utils/fileTransfer';

export const MAX_FILES = 10;
const MAX_BYTES = 20 * 1024 * 1024;
type Selection = File | DocumentPickerAsset;
type Summary = NonNullable<ReturnType<typeof summarizeRouteAttachment>>;
type RowStatus = 'unsupported' | 'damaged' | 'tooLarge' | 'duplicate' | 'ready' |
  'sending' | 'failed' | 'unknown' | 'sent' | 'cancelled';
export type Attachment = {
  name: string;
  status: RowStatus;
  size?: number;
  file?: TravelRouteUploadInput['file'];
  summary?: Summary;
};

const readBrowserFile = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = reader.onabort = () => reject(new Error('File read failed'));
  reader.readAsText(file);
});

const nameKey = (name: string) => name.trim().normalize('NFC').toLowerCase();

// The list provides no content hash. Treat equal names and sizes as a possible
// duplicate, never as proof that an interrupted POST succeeded.
export const matchesRoute = (row: Pick<Attachment, 'name' | 'size'>, routes: TravelRouteFile[]) =>
  routes.some(route => nameKey(route.original_name) === nameKey(row.name) &&
    (route.size === undefined || route.size <= 0 || !Number.isSafeInteger(route.size) || route.size === row.size));

export async function inspectAttachment(asset: Selection, previous: Attachment[], routes: TravelRouteFile[]): Promise<Attachment> {
  const name = String(asset.name ?? '').trim();
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : null;
  if (ext !== 'kml' && ext !== 'gpx') return { name, status: 'unsupported' };
  try {
    let size = asset.size;
    if (size !== undefined && size > MAX_BYTES) return { name, status: 'tooLarge' };
    if ('uri' in asset) {
      // Read the copied cache entry only after checking its actual size.
      const info = await inspectCacheEntry(asset.uri);
      if (!info.exists || info.isDirectory) return { name, status: 'damaged' };
      size = info.size;
    }
    if (!size || !Number.isSafeInteger(size) || size < 0) return { name, status: 'damaged' };
    if (size > MAX_BYTES) return { name, status: 'tooLarge' };
    if (matchesRoute({ name, size }, routes) || previous.some(row =>
      row.file && nameKey(row.name) === nameKey(name) && row.size === size)) {
      return { name, status: 'duplicate' };
    }
    const text = 'uri' in asset ? await readUriAsText(asset.uri) : await readBrowserFile(asset);
    const summary = summarizeRouteAttachment(text, ext);
    if (!summary) return { name, status: 'damaged' };
    const file = 'uri' in asset ? {
      uri: asset.uri, name,
      type: asset.mimeType || (ext === 'gpx' ? 'application/gpx+xml' : 'application/vnd.google-earth.kml+xml'),
    } : asset;
    return { name, size, summary, file, status: 'ready' };
  } catch {
    return { name, status: 'damaged' };
  }
}
