import type { RoutePoint, TransportMode } from '@/types/route';
import type { TripBikeType } from '@/api/plannedTripsTypes';
import { isTripBikeType } from '@/utils/bikeRoutingProfile';
import { RouteValidator } from '@/utils/routeValidator';

export const GUEST_MAP_DRAFT_KEY = 'map-route-draft-v1';
export const OWNED_MAP_ROUTE_KEY = 'map-route-owned-v1';
export const GUEST_MAP_DRAFT_TTL_MS = 30 * 60 * 1000;

export interface MapRouteDraft {
  owner: string;
  savedAt: number;
  transportMode: TransportMode;
  bikeType?: TripBikeType;
  points: RoutePoint[];
}

export const removeMapRouteDraft = (storage: Storage | undefined, key: string): void => {
  try { storage?.removeItem(key); } catch { /* blocked storage is optional */ }
};

export const writeMapRouteDraft = (storage: Storage | undefined, key: string, value: MapRouteDraft): boolean => {
  try {
    if (!storage) return false;
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
};

export const makeMapRouteDraft = (owner: string, transportMode: TransportMode, points: RoutePoint[], now = Date.now(), bikeType?: TripBikeType): MapRouteDraft | null => {
  if (!['car', 'foot', 'bike'].includes(transportMode) || !Array.isArray(points) || points.length < (owner === 'guest' ? 2 : 0) || points.length > RouteValidator.MAX_POINTS) return null;
  if (transportMode === 'bike' && bikeType !== undefined && !isTripBikeType(bikeType)) return null;
  if (new Set(points.map(point => point?.id)).size !== points.length) return null;
  if (points.some((point, index) => !point || typeof point.id !== 'string' || typeof point.address !== 'string' || point.address.length > 2000 ||
    !Number.isFinite(point.timestamp) || !Number.isFinite(point.coordinates?.lat) || !Number.isFinite(point.coordinates?.lng) ||
    Math.abs(point.coordinates.lat) > 90 || Math.abs(point.coordinates.lng) > 180 ||
    point.type !== (index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'waypoint'))) return null;
  if (points.length >= 2 && !RouteValidator.validate(points).valid) return null;
  return { owner, savedAt: now, transportMode, ...(transportMode === 'bike' && bikeType ? { bikeType } : {}), points: points.map(point => ({
    id: point.id, address: point.address, timestamp: point.timestamp, type: point.type,
    coordinates: { lat: point.coordinates.lat, lng: point.coordinates.lng },
  })) };
};

export const readMapRouteDraft = (storage: Storage | undefined, key: string, owner: string, now = Date.now()): MapRouteDraft | null => {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.owner === owner && Number.isFinite(parsed.savedAt) && parsed.savedAt <= now &&
      (owner !== 'guest' || now - parsed.savedAt < GUEST_MAP_DRAFT_TTL_MS)) {
      const valid = makeMapRouteDraft(owner, parsed.transportMode, parsed.points, parsed.savedAt, parsed.bikeType);
      if (valid) return valid;
    }
  } catch { /* fail closed */ }
  removeMapRouteDraft(storage, key);
  return null;
};
