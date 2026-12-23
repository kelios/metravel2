// Metadata classification only: not a guarantee of valid HEIC bytes or a decoder.
const HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);
const HEIC_EXTENSIONS = ['.heic', '.heif', '.heics', '.heifs'];

export function detectHeicLike(name: unknown, type: unknown): boolean {
  const normalizedType = String(type || '').trim().toLowerCase();
  if (HEIC_MIME_TYPES.has(normalizedType)) return true;

  const normalizedName = String(name || '').trim().toLowerCase();
  return HEIC_EXTENSIONS.some((extension) => normalizedName.endsWith(extension));
}

export function isHeicLikeFile(file: File): boolean {
  return detectHeicLike(file?.name, file?.type);
}
