import {
  COUNTRY_NAME_KEYS,
  ALL_QUESTS_ID,
  DEFAULT_NEARBY_RADIUS_KM,
  buildQuestCityCatalog,
  filterKidsQuests,
  filterNearbyQuests,
  filterQuestsByMapSearchArea,
  getQuestCountryName,
  canonicalizeMapViewportBounds,
  isCoordinateInMapViewport,
  isKidsQuest,
  isBikeQuest,
  resolveQuestMapCenter,
} from '@/screens/tabs/QuestsScreen.helpers';
import { resolveStoredQuestCatalogSelection } from '@/utils/questCatalogSelection';

import { haversineKm } from '@/utils/geo';

jest.mock('@/utils/geo', () => ({
  ...jest.requireActual('@/utils/geo'),
  haversineKm: jest.fn(jest.requireActual('@/utils/geo').haversineKm),
}));
const mockHaversine = jest.mocked(haversineKm);

describe('QuestsScreen helpers', () => {
  it('maps quest country codes shown in the catalog to country names', () => {
    expect(getQuestCountryName('DE')).toBe('Германия');
    expect(getQuestCountryName('FR')).toBe('Франция');
    expect(getQuestCountryName('NL')).toBe('Нидерланды');
    // Регресс: раньше эти коды отсутствовали и заголовок группы падал на сырой
    // код («GR», «HR», …) вместо русского названия страны.
    expect(getQuestCountryName('GR')).toBe('Греция');
    expect(getQuestCountryName('HR')).toBe('Хорватия');
    expect(getQuestCountryName('IT')).toBe('Италия');
    expect(getQuestCountryName('PT')).toBe('Португалия');
    expect(getQuestCountryName('RO')).toBe('Румыния');
    expect(getQuestCountryName('RS')).toBe('Сербия');
  });

  // #2869: блок C плана волны D. Пакет E2 (Дубай, Каир, Котор, Будва) заводит
  // первые квесты в ОАЭ, Египте и Черногории; без ключей заголовок группы
  // падал бы на сырой код («AE»). Остальные восемь — резерв следующих волн.
  it('names the block C countries added for wave E (#2869)', () => {
    expect(getQuestCountryName('AE')).toBe('ОАЭ');
    expect(getQuestCountryName('EG')).toBe('Египет');
    expect(getQuestCountryName('ME')).toBe('Черногория');
    expect(getQuestCountryName('GB')).toBe('Великобритания');
    expect(getQuestCountryName('IE')).toBe('Ирландия');
    expect(getQuestCountryName('IS')).toBe('Исландия');
    expect(getQuestCountryName('MT')).toBe('Мальта');
    expect(getQuestCountryName('MA')).toBe('Марокко');
    expect(getQuestCountryName('MX')).toBe('Мексика');
    expect(getQuestCountryName('CU')).toBe('Куба');
    expect(getQuestCountryName('ID')).toBe('Индонезия');
  });

  // #3768: пакеты H15 и H16 заводят первые квесты в этих пяти странах.
  it('names the countries of quest packages H15 and H16 (#3768)', () => {
    expect(getQuestCountryName('LK')).toBe('Шри-Ланка');
    expect(getQuestCountryName('TN')).toBe('Тунис');
    expect(getQuestCountryName('TJ')).toBe('Таджикистан');
    expect(getQuestCountryName('AR')).toBe('Аргентина');
    expect(getQuestCountryName('MY')).toBe('Малайзия');
  });

  it('falls back to the raw code for a country without a name key', () => {
    expect(getQuestCountryName('ZZ')).toBe('ZZ');
  });

  // #1393: раньше этот гард брал коды из `utils/geoCountry.ts` — таблицы
  // координатного резолвера. Источником страны для квеста он быть перестал:
  // фолбэк `getCountryCodeByCoords` убран из `questAdapters`, и код приходит
  // только полем `country_code` из `/quests/`. Гард, сторожащий не тот
  // источник, зелёный при любом состоянии реального — поэтому пин теперь по
  // кодам, которые прод реально отдаёт.
  it('has a Russian name for every country code the quests API returns', () => {
    // Снято с прод-API 2026-08-10: `/quests/?page_size=500`, 139 квестов,
    // 27 различных непустых `country_code`. Новая страна в каталоге — добавь
    // её код и сюда, и в COUNTRY_NAME_KEYS.
    const PROD_QUEST_COUNTRY_CODES = [
      'AL', 'AM', 'AT', 'BA', 'BG', 'BY', 'CY', 'CZ', 'DE', 'EE', 'ES', 'FR', 'GE', 'GR',
      'HR', 'HU', 'LT', 'LU', 'LV', 'NL', 'PL', 'PT', 'RO', 'RS', 'RU', 'SK', 'TR', 'UA',
    ]

    const missing = PROD_QUEST_COUNTRY_CODES.filter((code) => !COUNTRY_NAME_KEYS[code])
    expect(missing).toEqual([])
  });

  it('keeps quests inside the visible map bounds when searching this area', () => {
    const quests = [
      { id: 'west', lat: 53.9, lng: 27.5 },
      { id: 'east', lat: 53.95, lng: 28.1 },
      { id: 'outside', lat: 55.9, lng: 30.5 },
    ];

    const result = filterQuestsByMapSearchArea(
      quests,
      {
        latitude: 53.92,
        longitude: 27.8,
        bbox: {
          south: 53.7,
          west: 27.3,
          north: 54.1,
          east: 28.3,
        },
      },
      15,
    );

    expect(result.map((quest) => quest.id).sort()).toEqual(['east', 'west']);
  });

  it('uses the visible bbox as the primary filter and ignores radius inside a valid bbox', () => {
    const quests = [
      { id: 'inBboxFarFromCenter', lat: 54.05, lng: 28.25 },
      { id: 'outsideBbox', lat: 55.9, lng: 30.5 },
    ];

    // A tiny fallback radius (1 km) must NOT drop the in-bbox quest that sits far
    // from the area center: valid bbox is the sole gate, radius is fallback-only.
    const result = filterQuestsByMapSearchArea(
      quests,
      {
        latitude: 53.92,
        longitude: 27.8,
        bbox: { south: 53.7, west: 27.3, north: 54.1, east: 28.3 },
      },
      1,
    );

    expect(result.map((quest) => quest.id)).toEqual(['inBboxFarFromCenter']);
  });

  it('uses a single nearby distance threshold', () => {
    expect(DEFAULT_NEARBY_RADIUS_KM).toBe(50);
  });

  it('restores the full catalog instead of presenting a stale nearby selection', () => {
    expect(resolveStoredQuestCatalogSelection(null)).toBe(ALL_QUESTS_ID);
    expect(resolveStoredQuestCatalogSelection('__nearby__')).toBe(ALL_QUESTS_ID);
    expect(resolveStoredQuestCatalogSelection('minsk')).toBe('minsk');
  });

  it('filters nearby quests by finite coordinates and sorts them by distance', () => {
    const quests = [
      { id: 'far', lat: 53.98, lng: 27.56 },
      { id: 'invalid', lat: Number.NaN, lng: 27.56 },
      { id: 'near', lat: 53.905, lng: 27.56 },
      { id: 'outside', lat: 55.9, lng: 30.5 },
    ];

    const result = filterNearbyQuests(quests, { lat: 53.9, lng: 27.56 }, 30);

    expect(result.map((quest) => quest.id)).toEqual(['near', 'far']);
    expect(result.every((quest) => Number.isFinite(quest._distanceKm))).toBe(true);
    expect(filterNearbyQuests(quests, null, 30)).toEqual([]);
  });

  describe('one-pass nearby catalog parity (#5354)', () => {
    type Fixture = { id: string; lat: number; lng: number; payload?: string };
    type Origin = { lat: number; lng: number } | null;
    // Characterization of the old implementation: calculate on every finite
    // row, clone every finite row, discard out-of-radius rows, stable sort.
    const reference = (rows: Fixture[], origin: Origin, radius: number) => {
      if (!origin || !Number.isFinite(origin.lat) || !Number.isFinite(origin.lng) ||
          !Number.isFinite(radius) || radius < 0) return [];
      return rows.filter(q => Number.isFinite(q.lat) && Number.isFinite(q.lng))
        .map(q => ({ ...q, _distanceKm: haversineKm(origin.lat, origin.lng, q.lat, q.lng) }))
        .filter(q => q._distanceKm <= radius).sort((a, b) => a._distanceKm - b._distanceKm);
    };
    const fixtures: Fixture[] = [
      { id: 'zero', lat: 0, lng: 0 }, { id: 'tie-a', lat: 0, lng: 0.1 }, { id: 'tie-b', lat: 0, lng: -0.1 },
      { id: 'east', lat: 0, lng: 179.99 }, { id: 'west', lat: 0, lng: -179.99 },
      { id: 'pole-a', lat: 89.99, lng: 0 }, { id: 'pole-b', lat: 89.99, lng: 180 },
      { id: 'nan', lat: NaN, lng: 0 }, { id: 'infinite', lat: 0, lng: Infinity },
    ];
    it.each([
      [null, 30], [{ lat: NaN, lng: 0 }, 30], [{ lat: 0, lng: Infinity }, 30],
      [{ lat: 0, lng: 0 }, -1], [{ lat: 0, lng: 0 }, NaN], [{ lat: 0, lng: 0 }, Infinity],
      [{ lat: 0, lng: 0 }, 0], [{ lat: 0, lng: 0 }, 30], [{ lat: 0, lng: 179.99 }, 30],
      [{ lat: 89.99, lng: 0 }, 30], [{ lat: 0, lng: 0 }, 22000],
    ] as Array<[Origin, number]>)('exact ordered result and distance parity for origin %j, radius %s', (origin, radius) => {
      const rows = fixtures.map(row => Object.freeze({ ...row }));
      const frozenSnapshot = rows.map(row => ({ ...row }));
      mockHaversine.mockClear();
      const old = reference(rows, origin, radius);
      const oldCalls = mockHaversine.mock.calls.length;
      mockHaversine.mockClear();
      const actual = filterNearbyQuests(rows, origin, radius);
      expect(actual).toEqual(old);
      expect(mockHaversine).toHaveBeenCalledTimes(oldCalls);
      expect(rows).toEqual(frozenSnapshot);
    });
    it('clones only accepted rows in a representative large fixture, retaining exact distance work and result', () => {
      let clones = 0;
      const origin = { lat: 50, lng: 19 };
      const rows: Fixture[] = Array.from({ length: 2000 }, (_, i) => ({
        id: `row-${i}`, lat: i < 10 ? 50 + i / 10000 : -40 + i / 10000, lng: 19,
        get payload() { clones++; return 'synthetic'; },
      }));
      mockHaversine.mockClear();
      const old = reference(rows, origin, 30);
      const oldCalls = mockHaversine.mock.calls.length;
      const oldClones = clones;
      clones = 0;
      mockHaversine.mockClear();
      const actual = filterNearbyQuests(rows, origin, 30);
      expect(old).toHaveLength(10);
      expect(actual).toEqual(old);
      expect(oldCalls).toBe(2000);
      expect(mockHaversine).toHaveBeenCalledTimes(2000);
      expect(oldClones).toBe(2000);
      expect(clones).toBe(10);
    });
  });

  describe('isKidsQuest', () => {
    it('detects the kids tag among other tags', () => {
      expect(isKidsQuest(['family', 'kids', 'city'])).toBe(true);
      expect(isKidsQuest(['kids'])).toBe(true);
      expect(isKidsQuest(['age-5-7'])).toBe(true);
      expect(isKidsQuest(['age-8-10'])).toBe(true);
      expect(isKidsQuest(['age-11-14'])).toBe(true);
      expect(isKidsQuest(['teens'])).toBe(true);
    });

    it('is case- and whitespace-insensitive', () => {
      expect(isKidsQuest([' Kids '])).toBe(true);
      expect(isKidsQuest(['KIDS'])).toBe(true);
    });

    it('returns false without the kids tag or without tags', () => {
      expect(isKidsQuest(['family', 'city'])).toBe(false);
      expect(isKidsQuest([])).toBe(false);
      expect(isKidsQuest(undefined)).toBe(false);
      expect(isKidsQuest(null)).toBe(false);
    });
  });

  describe('isBikeQuest', () => {
    it('detects the bike tag and the velo synonym among other tags', () => {
      expect(isBikeQuest(['roadtrip', 'bike', 'nature'])).toBe(true);
      expect(isBikeQuest(['bike'])).toBe(true);
      expect(isBikeQuest(['velo'])).toBe(true);
    });

    it('is case- and whitespace-insensitive', () => {
      expect(isBikeQuest([' Bike '])).toBe(true);
      expect(isBikeQuest(['VELO'])).toBe(true);
    });

    it('returns false without the bike tag or without tags', () => {
      expect(isBikeQuest(['roadtrip', 'nature'])).toBe(false);
      expect(isBikeQuest([])).toBe(false);
      expect(isBikeQuest(undefined)).toBe(false);
      expect(isBikeQuest(null)).toBe(false);
    });
  });

  describe('quest audience filters', () => {
    const quests = [
      { id: 'regular-minsk', cityId: 'minsk', tags: ['city'] },
      { id: 'kids-minsk', cityId: 'minsk', tags: ['kids', 'family'] },
      { id: 'regular-brest', cityId: 'brest', tags: null },
      { id: 'kids-grodno', cityId: 'grodno', tags: [' Kids '] },
      { id: 'teens-vitebsk', cityId: 'vitebsk', tags: ['age-11-14', 'teens'] },
    ];

    it('also collects kids quests for the audience filter', () => {
      expect(filterKidsQuests(quests).map((quest) => quest.id)).toEqual([
        'kids-minsk',
        'kids-grodno',
        'teens-vitebsk',
      ]);
    });
  });

  describe('buildQuestCityCatalog', () => {
    // Каталог городов строится только из меты квестов (#1241): отдельного
    // запроса `/quests/cities/` на экране больше нет.
    const catalogQuests = [
      { id: 'regular-minsk', cityId: 'minsk-main', cityName: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.56 },
      { id: 'kids-minsk', cityId: 'minsk-kids', cityName: ' минск ', countryCode: 'by', lat: 53.92, lng: 27.6 },
      { id: 'regular-brest', cityId: 'brest', cityName: 'Брест', countryCode: 'BY', lat: 52.09, lng: 23.69 },
      { id: 'krakow-dragon', cityId: 'krakow', cityName: 'Краков', countryCode: 'PL', lat: 50.06, lng: 19.94 },
    ];

    it('builds the city list from quest meta and merges duplicate backend city ids', () => {
      const catalog = buildQuestCityCatalog(catalogQuests);

      expect(catalog.cities.map((city) => city.id)).toEqual(['minsk-main', 'brest', 'krakow']);
      expect(catalog.cities.map((city) => city.name)).toEqual(['Минск', 'Брест', 'Краков']);
      expect(catalog.cities.map((city) => city.countryCode)).toEqual(['BY', 'BY', 'PL']);
      expect(catalog.questsByCityId['minsk-main'].map((quest) => quest.id)).toEqual(['regular-minsk', 'kids-minsk']);
      expect(catalog.questsByCityId.brest.map((quest) => quest.id)).toEqual(['regular-brest']);
      expect(catalog.canonicalCityIdById['minsk-kids']).toBe('minsk-main');
    });

    it('names a city in the UI language when any of its quests is translated (#2198)', () => {
      // PL: непереведённые квесты несут русский источник, переведённый — «Kraków».
      const catalog = buildQuestCityCatalog([
        { id: 'krakow-ghosts', cityId: 'krakow', cityName: 'Краков', cityNameCanonical: 'Краков', countryCode: 'PL', lat: 50.06, lng: 19.94 },
        { id: 'krakow-dragon', cityId: 'krakow', cityName: 'Kraków', cityNameCanonical: 'Краков', countryCode: 'PL', lat: 50.05, lng: 19.93 },
        { id: 'warsaw-ru', cityId: 'warsaw', cityName: 'Варшава', cityNameCanonical: 'Варшава', countryCode: 'PL', lat: 52.23, lng: 21.01 },
      ]);

      expect(catalog.cities.map((city) => [city.id, city.name])).toEqual([['krakow', 'Kraków'], ['warsaw', 'Варшава']]);
      expect(catalog.questsByCityId.krakow.map((quest) => quest.id)).toEqual(['krakow-ghosts', 'krakow-dragon']);
    });

    it('centers a city on its quest starts, including quests of the merged duplicate', () => {
      const catalog = buildQuestCityCatalog(catalogQuests);
      const minsk = catalog.cities.find((city) => city.id === 'minsk-main');

      expect(minsk?.lat).toBeCloseTo((53.9 + 53.92) / 2, 6);
      expect(minsk?.lng).toBeCloseTo((27.56 + 27.6) / 2, 6);
    });

    it('skips quests without a city and leaves a city without usable coordinates uncentered', () => {
      const catalog = buildQuestCityCatalog([
        { id: 'orphan', cityId: null, cityName: 'Нигде', countryCode: 'BY', lat: 53.9, lng: 27.56 },
        { id: 'no-coords', cityId: 'gomel', cityName: 'Гомель', countryCode: 'BY', lat: NaN, lng: NaN },
      ]);

      expect(catalog.cities.map((city) => city.id)).toEqual(['gomel']);
      expect(catalog.cities[0].lat).toBeUndefined();
      expect(catalog.cities[0].lng).toBeUndefined();
    });

    it('does not pull the city center to null island when a quest has no coordinates', () => {
      const catalog = buildQuestCityCatalog([
        { id: 'with-coords', cityId: 'brest', cityName: 'Брест', countryCode: 'BY', lat: 52.09, lng: 23.69 },
        { id: 'null-coords', cityId: 'brest', cityName: 'Брест', countryCode: 'BY', lat: null, lng: null },
      ]);

      expect(catalog.cities[0].lat).toBeCloseTo(52.09, 6);
      expect(catalog.cities[0].lng).toBeCloseTo(23.69, 6);
    });

    it('keeps cities with the same name in different countries apart', () => {
      const catalog = buildQuestCityCatalog([
        { id: 'q1', cityId: 'brest-by', cityName: 'Брест', countryCode: 'BY', lat: 52.09, lng: 23.69 },
        { id: 'q2', cityId: 'brest-fr', cityName: 'Брест', countryCode: 'FR', lat: 48.39, lng: -4.48 },
      ]);

      expect(catalog.cities.map((city) => city.id)).toEqual(['brest-by', 'brest-fr']);
    });
  });

  it('falls back to the selected radius only when map bounds are unavailable', () => {
    const quests = [
      { id: 'near', lat: 53.9, lng: 27.5 },
      { id: 'far', lat: 54.5, lng: 28.5 },
    ];

    const result = filterQuestsByMapSearchArea(
      quests,
      {
        latitude: 53.9,
        longitude: 27.56,
      },
      15,
    );

    expect(result.map((quest) => quest.id)).toEqual(['near']);
  });

  // Карта каталога на 1440: высота ~620px даёт пол zoom 2 (мир = 1024px).
  // Колонка контента шире мира (≈1048px) → span ≈ 368°. Leaflet отдаёт
  // долготы за ±180 (центр 27.56 → west ≈ -157, east ≈ 212). Раньше такие
  // границы отвергались и поиск падал в радиус 30 км — «0 квестов».
  it('treats a viewport wider than the world as the full longitude, not a radius', () => {
    const worldPx = 256 * 2 ** 2;
    const panePx = 1048;
    const span = (panePx / worldPx) * 360;
    const centerLng = 27.56;
    const bbox = {
      south: 35,
      west: centerLng - span / 2,
      north: 62,
      east: centerLng + span / 2,
    };
    expect(span).toBeGreaterThan(360);
    expect(bbox.east).toBeGreaterThan(180);
    expect(canonicalizeMapViewportBounds(bbox)).toEqual({ south: 35, west: -180, north: 62, east: 180 });

    const quests = [
      { id: 'minsk', lat: 53.9, lng: 27.56 },
      { id: 'lisbon', lat: 38.72, lng: -9.14 },
      { id: 'too-north', lat: 70, lng: 27.56 },
    ];
    const result = filterQuestsByMapSearchArea(
      quests,
      { latitude: 50, longitude: 10, bbox },
      30,
    );

    expect(result.map((quest) => quest.id)).toEqual(['minsk', 'lisbon']);
    expect(filterQuestsByMapSearchArea(quests, { latitude: 50, longitude: 10 }, 30)).toEqual([]);
  });

  it('normalizes an unwrapped antimeridian span instead of dropping it', () => {
    expect(canonicalizeMapViewportBounds({ south: 0, west: 170, north: 20, east: 190 })).toEqual({
      south: 0,
      west: 170,
      north: 20,
      east: -170,
    });
    expect(isCoordinateInMapViewport(10, 179.5, { south: 0, west: 170, north: 20, east: 190 })).toBe(true);
    expect(isCoordinateInMapViewport(10, -179.5, { south: 0, west: 170, north: 20, east: 190 })).toBe(true);
    expect(isCoordinateInMapViewport(10, 0, { south: 0, west: 170, north: 20, east: 190 })).toBe(false);
  });

  it('supports viewports that cross the antimeridian', () => {
    expect(
      isCoordinateInMapViewport(10, 179.5, { south: 0, west: 170, north: 20, east: -170 }),
    ).toBe(true);
    expect(
      isCoordinateInMapViewport(10, -179.5, { south: 0, west: 170, north: 20, east: -170 }),
    ).toBe(true);
    expect(
      isCoordinateInMapViewport(10, 0, { south: 0, west: 170, north: 20, east: -170 }),
    ).toBe(false);
  });

  it('centers the map on text search results instead of the previous city or map area', () => {
    const center = resolveQuestMapCenter({
      searchTerm: 'минск',
      mapPoints: [
        { coord: '53.9,27.56' },
        { coord: '53.92,27.58' },
      ],
      activeMapAreaCenter: { latitude: 50.06, longitude: 19.94 },
      userLoc: { lat: 52.23, lng: 21.01 },
      selectedCity: { lat: 50.06, lng: 19.94 },
    });

    expect(center.latitude).toBeCloseTo(53.91);
    expect(center.longitude).toBeCloseTo(27.57);
  });

  it('keeps the map-area center first when there is no text search', () => {
    const center = resolveQuestMapCenter({
      searchTerm: '',
      mapPoints: [{ coord: '53.9,27.56' }],
      activeMapAreaCenter: { latitude: 50.06, longitude: 19.94 },
      userLoc: { lat: 52.23, lng: 21.01 },
      selectedCity: { lat: 53.9, lng: 27.56 },
    });

    expect(center).toEqual({ latitude: 50.06, longitude: 19.94 });
  });

  it('centers on the explicitly selected city over the user location', () => {
    // Регресс: выбор города в боковом меню не двигал карту, потому что
    // геолокация пользователя (далеко от города) была приоритетнее — маркер
    // города не появлялся.
    const center = resolveQuestMapCenter({
      searchTerm: '',
      mapPoints: [{ coord: '53.14,29.22' }],
      activeMapAreaCenter: null,
      userLoc: { lat: 50.06, lng: 19.94 },
      selectedCity: { lat: 53.14, lng: 29.22 },
    });

    expect(center).toEqual({ latitude: 53.14, longitude: 29.22 });
  });

  it('falls back to the user location when no city is selected (Рядом)', () => {
    const center = resolveQuestMapCenter({
      searchTerm: '',
      mapPoints: [{ coord: '53.9,27.56' }],
      activeMapAreaCenter: null,
      userLoc: { lat: 50.06, lng: 19.94 },
      selectedCity: null,
    });

    expect(center).toEqual({ latitude: 50.06, longitude: 19.94 });
  });
});
