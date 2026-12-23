/** Only the fields consumed by shared saved-point reads are required.
 * Legacy full records and current pins may carry additional fields; do not strip them.
 */
export type SavedPointIdentity = Readonly<{ id: number; latitude: number; longitude: number }>;

const finiteNumber = (value: unknown): number | null => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function decodeSavedPointId(value: unknown): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const id = finiteNumber((value as Record<string, unknown>).id);
  return id !== null && Number.isSafeInteger(id) && id !== 0 ? id : null;
}

export function decodeSavedPointIdentity(value: unknown): SavedPointIdentity | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = decodeSavedPointId(record);
  const latitude = finiteNumber(record.latitude);
  const longitude = finiteNumber(record.longitude);
  if (id === null ||
    latitude === null || latitude < -90 || latitude > 90 ||
    longitude === null || longitude < -180 || longitude > 180) return null;
  return { ...record, id, latitude, longitude };
}

export function readSavedPointIdentities(data: unknown): SavedPointIdentity[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap(value => {
    const identity = decodeSavedPointIdentity(value);
    return identity ? [identity] : [];
  });
}

/** Write helpers preserve even unrelated malformed raw entries rather than treating a read filter as an authoritative replacement. */
export const rawSavedPointRows = (data: unknown): unknown[] => Array.isArray(data) ? data : [];

export function parseSavedPointRouteCoord(coordStr?: string): { lat: number; lon: number } | null {
  if (!coordStr) return null;
  const parts = coordStr.replace(/;/g, ',').replace(/\s+/g, '').split(',');
  if (parts.length !== 2) return null;
  const [latValue, lonValue] = parts.map(finiteNumber);
  if (latValue === null || lonValue === null || latValue < -90 || latValue > 90 ||
    lonValue < -180 || lonValue > 180) return null;
  return { lat: latValue, lon: lonValue };
}
