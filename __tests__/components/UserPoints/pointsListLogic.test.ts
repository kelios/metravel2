import {
  POINTS_PRESETS,
  haversineKm,
  normalizeCategoryIdsFromPoint,
  pickRandomDistinct,
  sortPointsByPresetProximity,
} from '@/components/UserPoints/pointsListLogic';

describe('pointsListLogic', () => {
  it('exposes presets for quick recommendations', () => {
    expect(POINTS_PRESETS.length).toBeGreaterThan(0);
    expect(POINTS_PRESETS.some((p) => p.id === 'nature')).toBe(true);
  });

  it('calculates haversine distance', () => {
    const d = haversineKm(53.9, 27.56, 53.9, 27.57);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThan(2);
  });

  it('normalizes category ids from multiple payload shapes', () => {
    expect(normalizeCategoryIdsFromPoint({ category_ids: [1, '2', ' 3 '] })).toEqual(['1', '2', '3']);
    expect(normalizeCategoryIdsFromPoint({ categoryId: '9' })).toEqual(['9']);
    expect(normalizeCategoryIdsFromPoint({ category: 7 })).toEqual(['7']);
    expect(normalizeCategoryIdsFromPoint(null)).toEqual([]);
  });

  it('returns unique random items with requested count', () => {
    const spy = jest
      .spyOn(Math, 'random')
      .mockReturnValueOnce(0.1)
      .mockReturnValueOnce(0.1)
      .mockReturnValueOnce(0.6)
      .mockReturnValueOnce(0.9);

    const result = pickRandomDistinct([10, 20, 30, 40], 3);
    expect(result.length).toBe(3);
    expect(new Set(result).size).toBe(3);

    spy.mockRestore();
  });

  it('scores visible lake results against eligible context without adding context rows or counting self', () => {
    const preset = POINTS_PRESETS.find(p => p.id === 'lakes')!;
    const lakes = [
      { id: 1, latitude: 51, longitude: 20, categoryIds: ['lake'] },
      { id: 2, latitude: 50, longitude: 19, categoryIds: ['lake'] },
    ];
    const beach = { id: 3, latitude: 50.05, longitude: 19, categoryIds: ['beach'] };
    const resolver = (names: string[]) => names.includes('Пляж') ? ['beach'] : [];
    const sorted = sortPointsByPresetProximity(lakes, preset, resolver, [...lakes, beach]);
    expect(sorted.map(point => point.id)).toEqual([2, 1]);
    expect(sortPointsByPresetProximity(lakes, preset, resolver, lakes).map(point => point.id)).toEqual([1, 2]);
  });

  it.each([[0, 10.01, 10.05], [50, 10.05, 10.12], [60, 10.05, 10.15], [75, 10.01, 10.20], [-75, -10.01, -10.20], [0, 179.99, -179.99], [89.99, 0, 180]])(
    'finds nearby context at latitude %s across longitude grid edges (#4826)', (lat, start, end) => {
      const preset = POINTS_PRESETS.find(p => p.id === 'lakes')!;
      expect(haversineKm(lat, start, lat, end)).toBeLessThan(preset.proximityKm);
      const lake = { id: 2, latitude: lat, longitude: start, categoryIds: ['lake'] };
      const farLake = { id: 1, latitude: 0, longitude: 90, categoryIds: ['lake'] };
      const beach = { id: 3, latitude: lat, longitude: end, categoryIds: ['beach'] };
      const outside = { id: 4, latitude: 1, longitude: 90, categoryIds: ['beach'] };
      const resolver = () => ['beach'];
      const sorted = sortPointsByPresetProximity([farLake, lake], preset, resolver, [beach, outside]);
      expect(sorted.map(p => p.id)).toEqual([2, 1]);
      expect(sorted.map(p => Reflect.get(p, '__presetScore'))).toEqual([1, 0]);
    },
  );

  it('retains the exact distance cutoff and never treats invalid coordinates as real zero', () => {
    const preset = POINTS_PRESETS.find(p => p.id === 'lakes')!;
    const lake = { id: 1, latitude: 0, longitude: 0, categoryIds: ['lake'] };
    const near = { id: 2, latitude: 0.02, longitude: 0.02, categoryIds: ['beach'] };
    const far = { id: 3, latitude: 0.06, longitude: 0.06, categoryIds: ['service'] };
    const invalid = { id: 4, latitude: '', longitude: null, categoryIds: ['service'] };
    const candidates = Array.from({ length: 3000 }, (_, i) => ({ id: i + 10, latitude: 40 + i / 1000, longitude: 40, categoryIds: ['service'] }));
    const result = sortPointsByPresetProximity<Record<string, unknown>>([lake], preset, () => ['beach', 'service'], [near, far, invalid, ...candidates]);
    expect(Reflect.get(result[0], '__presetScore')).toBe(1);
  });

  it('sorts points by nearby preset category score', () => {
    const activePreset = POINTS_PRESETS.find((p) => p.id === 'nature') ?? null;
    const points = [
      { id: 1, name: 'A', latitude: 53.9, longitude: 27.56, categoryIds: ['lake'] },
      { id: 2, name: 'B', latitude: 53.9002, longitude: 27.5602, categoryIds: ['rock'] },
      { id: 3, name: 'C', latitude: 54.5, longitude: 28.2, categoryIds: ['city'] },
    ];

    const sorted = sortPointsByPresetProximity(points, activePreset, (names) =>
      names.includes('Скала') ? ['rock'] : []
    );

    expect(sorted[0]?.id).toBe(1);
  });
});

// #3132: индекс поиска и нормализация запроса.
describe('point search normalization (#3132, #3161 — поиск считает сервер)', () => {
  const { normalizePointSearchText } = require('@/components/UserPoints/pointsListLogic');

  it('normalizes case, whitespace and ё', () => {
    expect(normalizePointSearchText('  Ёлка   у ОЗЕРА ')).toBe('елка у озера');
    expect(normalizePointSearchText(null)).toBe('');
  });
});
