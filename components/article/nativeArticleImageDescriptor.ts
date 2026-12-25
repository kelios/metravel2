import type { ImagePickerAsset } from 'expo-image-picker';

// The backend validates actual bytes and the filename extension. Picker metadata
// determines the multipart declaration only; never convert bytes or guess JPEG.
const extensions = new Map([
  ['gif', 'image/gif'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'],
  ['png', 'image/png'], ['webp', 'image/webp'], ['heic', 'image/heic'], ['heif', 'image/heif'],
]);
const canonicalExtension = new Map([
  ['image/gif', 'gif'], ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'],
  ['image/heic', 'heic'], ['image/heif', 'heif'], ['image/heic-sequence', 'heic'], ['image/heif-sequence', 'heif'],
]);
const suffix = (name: string): string | undefined => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
const basename = (value: string): string => value.split(/[\\/]/).pop() ?? '';

export function nativeArticleImageDescriptor(asset: Pick<ImagePickerAsset, 'uri' | 'fileName'> & { mimeType?: string | null }) {
  if (typeof asset.uri !== 'string' || !asset.uri.trim()) return null;
  const uriName = basename(asset.uri.split(/[?#]/, 1)[0]);
  const pickerName = typeof asset.fileName === 'string' ? basename(asset.fileName) : '';
  if (asset.mimeType != null && typeof asset.mimeType !== 'string') return null;
  const declared = typeof asset.mimeType === 'string' ? asset.mimeType.trim().toLowerCase() : undefined;
  const explicit = declared !== undefined && declared !== 'application/octet-stream';
  let type = explicit ? declared : undefined;
  if (explicit && (!type || !canonicalExtension.has(type))) return null;
  if (!explicit) {
    const nameSuffix = suffix(pickerName);
    const fromName = extensions.get(nameSuffix ?? '');
    const fromUri = extensions.get(suffix(uriName) ?? '');
    if (nameSuffix && !fromName) return null;
    if (fromName && fromUri && fromName !== fromUri) return null;
    type = fromName ?? fromUri;
  }
  const extension = type && canonicalExtension.get(type);
  if (!type || !extension) return null;
  const raw = pickerName || uriName || 'image';
  const stem = raw.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 96) || 'image';
  return { uri: asset.uri, name: `${stem}.${extension}`, type };
}
