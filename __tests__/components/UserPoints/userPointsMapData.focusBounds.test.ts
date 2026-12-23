import { wrappedBoundsReference } from '@/utils/circularLongitude';
import { getUserPointsFocusBounds, getUserPointsCenter } from '@/components/UserPoints/userPointsMapData';

// #3131: стартовая область карты — там, где точек больше всего, а не рамка по
// выбросам, из-за которой карта открывалась на весь мир.
describe('getUserPointsFocusBounds', () => {
  const cluster = Array.from({ length: 20 }, (_, i) => ({
    latitude: 53 + (i % 5) * 0.5,
    longitude: 24 + Math.floor(i / 5) * 0.5,
  }));

  it('returns null without coordinates', () => {
    expect(getUserPointsFocusBounds([])).toBeNull();
    expect(getUserPointsFocusBounds([{ latitude: NaN, longitude: 1 }])).toBeNull();
  });

  it('keeps the dense 90 % and drops far outliers', () => {
    const outliers = [
      { latitude: 18.5, longitude: -69.9 }, // Карибы
      { latitude: 19.1, longitude: 72.9 }, // Индия
    ];
    const bounds = getUserPointsFocusBounds([...cluster, ...outliers]);
    expect(bounds).not.toBeNull();
    const [[minLat, minLng], [maxLat, maxLng]] = bounds!;
    expect(minLat).toBeGreaterThanOrEqual(53);
    expect(maxLat).toBeLessThanOrEqual(55);
    expect(minLng).toBeGreaterThanOrEqual(24);
    expect(maxLng).toBeLessThanOrEqual(26);
  });

  it('covers all points when there are two or fewer', () => {
    const bounds = getUserPointsFocusBounds([
      { latitude: 53.9, longitude: 27.5 },
      { latitude: 18.5, longitude: -69.9 },
    ]);
    expect(bounds).toEqual([
      [18.5, -69.9],
      [53.9, 27.5],
    ]);
  });

  it('fits a compact interval at the antimeridian and preserves ordinary single points', () => {
    const points = [{ latitude: 50, longitude: 179.9 }, { latitude: 50, longitude: -179.9 }];
    const bounds = getUserPointsFocusBounds(points)!;
    expect(bounds[1][1] - bounds[0][1]).toBeCloseTo(0.2, 6);
    expect(Math.abs((bounds[1][1] + bounds[0][1]) / 2)).toBeCloseTo(180, 6);
    expect(getUserPointsFocusBounds([points[0]])).toEqual([[50, 179.9], [50, 179.9]]);
  });

  it('preserves canonical point/viewport copies when a route polyline uses canonical geometry', () => {
    const points = [{ latitude: 50, longitude: 179.9 }, { latitude: 50, longitude: -179.9 }];
    expect(wrappedBoundsReference(getUserPointsFocusBounds(points, 0.9))).toBeDefined();
    const canonical = getUserPointsFocusBounds(points, 0.9, false);
    expect(canonical).toEqual([[50, -179.9], [50, 179.9]]);
    expect(wrappedBoundsReference(canonical)).toBeUndefined();
    expect(getUserPointsCenter(undefined, points, false)).toEqual({ lat: 50, lng: 0 });
  });

  it('share=1 keeps every point', () => {
    const outlier = { latitude: -20.2, longitude: 57.5 };
    const bounds = getUserPointsFocusBounds([...cluster, outlier], 1);
    expect(bounds![0][0]).toBe(-20.2);
  });
});

describe('getUserPointsCenter (#3135)', () => {
  const { getUserPointsCenter } = require('@/components/UserPoints/userPointsMapData')
  it('геолокация → центр коллекции → null (без зашитой столицы)', () => {
    expect(getUserPointsCenter({ lat: 50, lng: 20 }, [{ latitude: 10, longitude: 10 }] as any)).toEqual({ lat: 50, lng: 20 })
    expect(getUserPointsCenter(undefined, [{ latitude: 10, longitude: 10 }, { latitude: 20, longitude: 30 }] as any)).toEqual({ lat: 15, lng: 20 })
    expect(getUserPointsCenter(undefined, [])).toBeNull()
  })
  it('centers a dateline pair near 180 rather than Greenwich', () => {
    expect(Math.abs(getUserPointsCenter(undefined, [
      { latitude: 50, longitude: 179.9 }, { latitude: 50, longitude: -179.9 },
    ])!.lng)).toBeCloseTo(180, 6);
  });
  it('пины с координатой-строкой или null не дают NaN: считаются только конечные числа', () => {
    const pins = [{ latitude: '10', longitude: '10' }, { latitude: null, longitude: null }, { latitude: 20, longitude: 30 }]
    expect(getUserPointsCenter(undefined, pins as any)).toEqual({ lat: 15, lng: 20 })
    expect(getUserPointsCenter(undefined, [{ latitude: null, longitude: undefined }] as any)).toBeNull()
  })
})
