import { routeCache, RouteGeometryCache } from '@/utils/routeCache';
import { routeRequestLimiter, RouteRequestLimiter } from '@/utils/routeRequestLimiter';

describe('routeCache', () => {
  beforeEach(() => {
    routeCache.clear();
    routeRequestLimiter.reset();
    jest.clearAllTimers();
  });

  describe('caching', () => {
    it('should cache route successfully', () => {
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const coords: [number, number][] = [[27.5590, 53.9006], [27.5645, 53.9053], [27.5700, 53.9100]];
      const distance = 5000;

      routeCache.set(points, 'car', coords, distance);

      const cached = routeCache.get(points, 'car');
      expect(cached).not.toBeNull();
      expect(cached?.coords).toEqual(coords);
      expect(cached?.distance).toEqual(distance);
    });

    it('should return null for uncached route', () => {
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const cached = routeCache.get(points, 'car');
      expect(cached).toBeNull();
    });

    it('should differentiate routes by transport mode', () => {
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const carCoords: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const bikeCoords: [number, number][] = [[27.5590, 53.9006], [27.5620, 53.9030], [27.5700, 53.9100]];

      routeCache.set(points, 'car', carCoords, 5000);
      routeCache.set(points, 'bike', bikeCoords, 6000);

      const carCached = routeCache.get(points, 'car');
      const bikeCached = routeCache.get(points, 'bike');

      expect(carCached?.coords).toEqual(carCoords);
      expect(bikeCached?.coords).toEqual(bikeCoords);
    });

    it('should differentiate routes by points', () => {
      const points1: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const points2: [number, number][] = [[27.5590, 53.9006], [27.5800, 53.9200]];
      const coords1: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const coords2: [number, number][] = [[27.5590, 53.9006], [27.5800, 53.9200]];

      routeCache.set(points1, 'car', coords1, 5000);
      routeCache.set(points2, 'car', coords2, 6000);

      const cached1 = routeCache.get(points1, 'car');
      const cached2 = routeCache.get(points2, 'car');

      expect(cached1?.distance).toEqual(5000);
      expect(cached2?.distance).toEqual(6000);
    });

    it('caps distinct routes and retains the recently read entry', () => {
      const points = (id: number): [number, number][] => [[id, 1]];
      for (let id = 0; id < 64; id++) {
        routeCache.set(points(id), 'car', points(id), 1);
      }
      expect(routeCache.get(points(0), 'car')).not.toBeNull();
      for (let id = 64; id < 500; id++) {
        routeCache.set(points(id), 'car', points(id), 1);
        expect(routeCache.get(points(0), 'car')).not.toBeNull();
      }
      expect(routeCache.getStats().cacheSize).toBe(64);
      expect(routeCache.get(points(1), 'car')).toBeNull();
    });

    it('evicts expired keys on insertion without reading them', () => {
      const clock = jest.spyOn(Date, 'now').mockReturnValue(10_000);
      try {
        routeCache.set([[1, 1]], 'car', [[1, 1]], 1);
        routeCache.set([[2, 2]], 'car', [[2, 2]], 1);
        clock.mockReturnValue(10_000 + 3_600_001);
        routeCache.set([[3, 3]], 'car', [[3, 3]], 1);
        expect(routeCache.getStats().cacheSize).toBe(1);
      } finally {
        clock.mockRestore();
      }
    });

    it('caps total geometry and skips individually oversized routes and keys', () => {
      const coords: [number, number][] = Array.from({ length: 30_000 }, () => [1, 1]);
      routeCache.set([[1, 1]], 'car', coords, 1);
      routeCache.set([[2, 2]], 'car', coords, 1);
      expect(routeCache.getStats().cacheSize).toBe(1);
      expect(routeCache.get([[1, 1]], 'car')).toBeNull();
      routeCache.set([[3, 3]], 'car', [...coords, ...coords], 1);
      routeCache.set(Array.from({ length: 20_000 }, () => [1, 1]), 'car', [[1, 1]], 1);
      expect(routeCache.getStats().cacheSize).toBe(1);
    });

    it('should expire cache after duration', () => {
      jest.useFakeTimers();
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const coords: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];

      routeCache.set(points, 'car', coords, 5000);
      expect(routeCache.get(points, 'car')).not.toBeNull();

      // Advance time by 1 hour + 1 second
      jest.advanceTimersByTime(1000 * 60 * 60 + 1000);

      expect(routeCache.get(points, 'car')).toBeNull();

      jest.useRealTimers();
    });
  });

  describe('rate limiting', () => {
    it('should allow request when not rate limited', () => {
      expect(routeRequestLimiter.canMakeRequest()).toBe(true);
    });

    it('should record request', () => {
      routeRequestLimiter.recordRequest();
      const stats = routeRequestLimiter.getStats();
      expect(stats.requestCount).toBe(1);
    });

    it('should enforce minimum interval between requests', () => {
      jest.useFakeTimers();
      routeRequestLimiter.recordRequest();
      expect(routeRequestLimiter.canMakeRequest()).toBe(false);

      // Advance time by 500ms (minimum interval)
      jest.advanceTimersByTime(500);
      expect(routeRequestLimiter.canMakeRequest()).toBe(true);

      jest.useRealTimers();
    });

    it('should enforce rate limit per minute', () => {
      jest.useFakeTimers();
      const MAX_REQUESTS = 30;

      // Make 30 requests
      for (let i = 0; i < MAX_REQUESTS; i++) {
        routeRequestLimiter.recordRequest();
        jest.advanceTimersByTime(500); // Advance time to allow next request
      }

      // 31st request should be blocked
      expect(routeRequestLimiter.canMakeRequest()).toBe(false);

      // Advance time by 1 minute to reset
      jest.advanceTimersByTime(1000 * 60);
      expect(routeRequestLimiter.canMakeRequest()).toBe(true);

      jest.useRealTimers();
    });

    it('should calculate time until next request', () => {
      jest.useFakeTimers();
      routeRequestLimiter.recordRequest();

      const timeUntilNext = routeRequestLimiter.getTimeUntilNextRequest();
      expect(timeUntilNext).toBeGreaterThan(0);
      expect(timeUntilNext).toBeLessThanOrEqual(500);

      jest.useRealTimers();
    });

    it('should reset rate limit after window expires', () => {
      jest.useFakeTimers();

      routeRequestLimiter.recordRequest();
      expect(routeRequestLimiter.canMakeRequest()).toBe(false);

      // Advance time by 1 minute + 1 second
      jest.advanceTimersByTime(1000 * 60 + 1000);

      expect(routeRequestLimiter.canMakeRequest()).toBe(true);

      jest.useRealTimers();
    });
  });

  describe('statistics', () => {
    it('should return cache statistics', () => {
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const coords: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];

      routeCache.set(points, 'car', coords, 5000);
      routeRequestLimiter.recordRequest();

      expect(routeCache.getStats().cacheSize).toBe(1);
      const stats = routeRequestLimiter.getStats();
      expect(stats.requestCount).toBe(1);
      expect(stats.canMakeRequest).toBe(false);
      expect(stats.timeUntilReset).toBeGreaterThan(0);
    });
  });

  describe('clear', () => {
    it('clears only geometry and retains the independent active quota', () => {
      const points: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];
      const coords: [number, number][] = [[27.5590, 53.9006], [27.5700, 53.9100]];

      routeCache.set(points, 'car', coords, 5000);
      routeRequestLimiter.recordRequest();

      routeCache.clear();

      expect(routeCache.get(points, 'car')).toBeNull();
      expect(routeRequestLimiter.canMakeRequest()).toBe(false);
      expect(routeCache.getStats().cacheSize).toBe(0);
      expect(routeRequestLimiter.getStats().requestCount).toBe(1);
      routeRequestLimiter.reset();
      expect(routeRequestLimiter.canMakeRequest()).toBe(true);
      expect(routeRequestLimiter.getStats().requestCount).toBe(0);
    });
  });
});


it('separates deterministic cache and active limiter instances, including window rollover (#5233)', () => {
  let now = 0;
  const clock = () => now;
  const cache = new RouteGeometryCache(clock);
  const limiter = new RouteRequestLimiter({ now: clock });
  const second = new RouteRequestLimiter({ now: clock });
  expect(limiter.isRequestLimiterActive()).toBe(true);
  expect(limiter.canMakeRequest()).toBe(true);
  const points: [number, number][] = [[19, 50], [20, 51]];
  cache.set(points, 'foot', points, 1000);
  limiter.recordRequest();
  cache.clear();
  expect(cache.get(points, 'foot')).toBeNull();
  expect(limiter.canMakeRequest()).toBe(false);
  expect(second.canMakeRequest()).toBe(true);
  now = 500;
  for (let i = 1; i < 30; i++) { expect(limiter.canMakeRequest()).toBe(true); limiter.recordRequest(); now += 500; }
  expect(limiter.canMakeRequest()).toBe(false);
  expect(limiter.getTimeUntilNextRequest()).toBe(60000 - now);
  expect(limiter.getStats().requestCount).toBe(30);
  now = 60000;
  expect(limiter.canMakeRequest()).toBe(true);
  limiter.recordRequest();
  now = 119950;
  limiter.recordRequest();
  now = 120000;
  expect(limiter.canMakeRequest()).toBe(false);
  expect(limiter.getTimeUntilNextRequest()).toBe(450);
  now += 450;
  expect(limiter.canMakeRequest()).toBe(true);
  expect(limiter.getStats().requestCount).toBe(0);
});
