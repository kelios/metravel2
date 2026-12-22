import { CoordinateConverter } from './coordinateConverter';

/** Do not coerce null, whitespace or booleans to database identifiers. */
export function positiveIntegerId(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function normalizedPointCategoryIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map(positiveIntegerId).filter((id): id is number => id !== null);
}

/** Legacy selection fields also accept country codes and category slugs. */
export function hasSelection(value: unknown): boolean {
  return Array.isArray(value) && value.some(item => positiveIntegerId(item) !== null ||
    (typeof item === 'string' && /^[a-z][a-z0-9_-]*$/i.test(item.trim()) && !/^(?:null|undefined|nan|true|false)$/i.test(item.trim())));
}

function finiteCoord(value: unknown): number {
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
}

export function hasValidRouteCoordinates(point: unknown): boolean {
  if (!point || typeof point !== 'object' || Array.isArray(point)) return false;
  const row = point as Record<string, unknown>;
  return CoordinateConverter.isValid({ lat: finiteCoord(row.lat), lng: finiteCoord(row.lng) });
}

/** A durable URL or legacy image filename, not a local preview or placeholder. */
export function isDurableImageUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  if (!url || url.startsWith('__draft_placeholder__') || /\s/.test(url)) return false;
  if (/^https?:\/\//i.test(url)) {
    try { const parsed = new URL(url); return Boolean(parsed.hostname && parsed.pathname !== '/'); } catch { return false; }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) return false;
  return /^(?:\/?[^/]+\/)+[^/]+$/.test(url) || /\.(?:png|jpe?g|webp|gif|avif|heic|heif|svg)(?:[?#].*)?$/i.test(url);
}

export function isDurableGalleryItem(item: unknown): boolean {
  if (typeof item === 'string') return isDurableImageUrl(item);
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const value = item as Record<string, unknown>;
  return isDurableImageUrl(value.url) && (value.id == null || positiveIntegerId(value.id) !== null);
}
