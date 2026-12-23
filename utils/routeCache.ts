interface CacheEntry {
  coords: [number, number][];
  distance: number;
  duration: number;
  timestamp: number;
  verifiedOrsMode?: 'car' | 'bike' | 'foot';
}

const CACHE_DURATION = 1000 * 60 * 60; // 1 hour
const MAX_CACHE_ENTRIES = 64;
const MAX_CACHE_COORDINATES = 50_000;
const MAX_CACHE_KEY_CHARS = 64_000;
export class RouteGeometryCache {
  constructor(private readonly now: () => number = () => Date.now()) {}
  private cache: Map<string, CacheEntry> = new Map();
  private cachedCoordinates = 0;
  private cachedKeyChars = 0;
  private generateKey(
    points: [number, number][],
    transportMode: string
  ): string {
    const pointsStr = points.map(p => p.join(',')).join('|');
    return `${transportMode}:${pointsStr}`;
  }

  private evict(key: string, entry: CacheEntry): void {
    this.cache.delete(key);
    this.cachedCoordinates -= entry.coords.length;
    this.cachedKeyChars -= key.length;
  }

  get(
    points: [number, number][],
    transportMode: string
  ): CacheEntry | null {
    const key = this.generateKey(points, transportMode);
    const entry = this.cache.get(key);

    if (!entry) return null;

    // Check if cache is still valid
    if (this.now() - entry.timestamp > CACHE_DURATION) {
      this.evict(key, entry);
      return null;
    }

    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry;
  }

  set(
    points: [number, number][],
    transportMode: string,
    coords: [number, number][],
    distance: number,
    duration: number = 0,
    verifiedOrsMode?: 'car' | 'bike' | 'foot'
  ): void {
    const key = this.generateKey(points, transportMode);
    const now = this.now();
    for (const [cachedKey, entry] of this.cache) {
      if (cachedKey === key || now - entry.timestamp > CACHE_DURATION) {
        this.evict(cachedKey, entry);
      }
    }
    if (coords.length > MAX_CACHE_COORDINATES || key.length > MAX_CACHE_KEY_CHARS) return;

    this.cache.set(key, {
      coords,
      distance,
      duration,
      timestamp: now,
      ...(verifiedOrsMode ? { verifiedOrsMode } : {}),
    });
    this.cachedCoordinates += coords.length;
    this.cachedKeyChars += key.length;
    for (const [oldestKey, entry] of this.cache) {
      if (
        this.cache.size <= MAX_CACHE_ENTRIES &&
        this.cachedCoordinates <= MAX_CACHE_COORDINATES &&
        this.cachedKeyChars <= MAX_CACHE_KEY_CHARS
      ) break;
      this.evict(oldestKey, entry);
    }
  }

  clear(): void {
    this.cache.clear();
    this.cachedCoordinates = 0;
    this.cachedKeyChars = 0;
  }

  getStats() {
    return { cacheSize: this.cache.size };
  }
}

export const routeCache = new RouteGeometryCache();
