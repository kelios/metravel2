import { translate as i18nT, type TranslationKey } from '@/i18n';
import { EARTH_RADIUS_KM, haversineKm as haversineKmShared } from '@/utils/geoDistance';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';

export type PointsPreset = {
  id: string;
  labelKey: TranslationKey;
  baseCategoryNames: string[];
  nearbyCategoryNames: string[];
  proximityKm: number;
};

export const POINTS_PRESETS: PointsPreset[] = [
  {
    id: 'hike_mountains',
    labelKey: 'map:components.UserPoints.pointsListLogic.pohod_v_gory_9aa66407',
    baseCategoryNames: ['Гора', 'Горный хребет', 'Перевал', 'Треккинговый маршрут'],
    nearbyCategoryNames: [
      'Приют',
      'Заповедник',
      'Национальный парк',
      'Озеро',
      'Родник',
      'Река',
      'Ручей',
      'Водопад',
      'Скала',
      'Утес',
      'Ущелье',
      'Долина',
      'Каньон',
      'Пещера',
      'Ледник',
      'Экологическая тропа',
      'Обзорная точка',
      'Кемпинг',
      'Парковка',
      'Горячий источник',
    ],
    proximityKm: 10,
  },
  {
    id: 'history_ruins',
    labelKey: 'map:components.UserPoints.pointsListLogic.ruiny_8c403d16',
    baseCategoryNames: [
      'Руины',
      'Руины замка',
      'Руины усадьбы',
      'Руины мельницы',
      'Руины дворца',
      'Руины моста',
      'Руины церкви',
      'Замок',
      'Крепость',
      'Форт',
      'Усадьба',
      'Древний город',
      'Археологическая достопримечательность',
      'Акведук',
      'Амфитеатр',
      'Арка',
      'Башня',
      'Бункер',
      'Дот',
    ],
    nearbyCategoryNames: [
      'Музей',
      'Музей под открытым небом',
      'Памятник',
      'Религиозная достопримечательность',
      'Церковь',
      'Собор',
      'Часовня',
      'Монастырь',
      'Дворец',
      'Обзорная точка',
      'Парк',
      'Рынок',
      'Кафе',
      'Ресторан',
      'Парковка',
    ],
    proximityKm: 8,
  },
  {
    id: 'lakes',
    labelKey: 'map:components.UserPoints.pointsListLogic.ozera_26a9aa68',
    baseCategoryNames: ['Озеро'],
    nearbyCategoryNames: ['Родник', 'Водопад', 'Парк', 'Лес', 'Место отдыха', 'Пляж', 'Скала'],
    proximityKm: 6,
  },
  {
    id: 'with_kids',
    labelKey: 'map:components.UserPoints.pointsListLogic.s_detmi_e08eff8f',
    baseCategoryNames: ['Парк развлечений', 'Парк', 'Место отдыха'],
    nearbyCategoryNames: ['Кафе', 'Ресторан', 'Туалет', 'Остановка', 'Музей', 'Пляж', 'Озеро'],
    proximityKm: 4,
  },
  {
    id: 'nature',
    labelKey: 'map:components.UserPoints.pointsListLogic.priroda_ea99e5ea',
    baseCategoryNames: ['Заповедник', 'Лес', 'Парк', 'Водопад', 'Озеро'],
    nearbyCategoryNames: ['Родник', 'Скала', 'Пещера', 'Гора', 'Место отдыха'],
    proximityKm: 10,
  },
];

export const getPointsPresetLabel = (preset: PointsPreset): string =>
  i18nT(preset.labelKey);

export const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number =>
  haversineKmShared(lat1, lon1, lat2, lon2);

export const pickRandomDistinct = <T,>(items: T[], count: number): T[] => {
  const n = items.length;
  if (count <= 0 || n === 0) return [];
  if (count >= n) return items.slice();

  const result: T[] = [];
  const picked = new Set<number>();
  while (result.length < count) {
    const idx = Math.floor(Math.random() * n);
    if (picked.has(idx)) continue;
    picked.add(idx);
    result.push(items[idx]);
  }
  return result;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;

const toTrimmedStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map((v) => String(v).trim()).filter(Boolean)
    : [];

export const normalizeCategoryIdsFromPoint = (point: unknown): string[] => {
  const src = asObject(point);
  if (!src) return [];

  const multiAlt = src.categories ?? src.categories_ids;
  const fromMultiAlt = toTrimmedStrings(multiAlt);
  if (fromMultiAlt.length > 0) return fromMultiAlt;

  const direct = src.categoryIds ?? src.category_ids;
  const fromDirect = toTrimmedStrings(direct);
  if (fromDirect.length > 0) return fromDirect;

  const single = src.categoryId ?? src.category_id;
  if (single != null && String(single).trim()) return [String(single).trim()];

  const legacy = src.category;
  if (legacy != null && String(legacy).trim()) return [String(legacy).trim()];

  return [];
};

export const sortPointsByPresetProximity = <T extends Record<string, unknown>>(
  list: T[],
  activePreset: PointsPreset | null,
  resolveCategoryIdsByNames: (names: string[]) => string[],
  candidatePoints: T[] = list,
): T[] => {
  if (!activePreset) return list;

  const proximityKm = Number(activePreset.proximityKm);
  if (!Number.isFinite(proximityKm) || proximityKm <= 0) return list;

  const wantedIds = resolveCategoryIdsByNames(activePreset.nearbyCategoryNames);
  if (wantedIds.length === 0) return list;

  // A spherical radius corresponds to a chord on the unit sphere. Two points
  // inside it differ by at most that chord along *each* Cartesian axis, so a
  // fixed 27-cell neighborhood is sufficient at all latitudes and the dateline.
  // The exact Haversine below still decides membership, not the bounding cube.
  const cellSize = Math.max(Number.EPSILON * 8,
    2 * Math.sin(Math.min(Math.PI, proximityKm / EARTH_RADIUS_KM) / 2) + Number.EPSILON * 8);
  const coordinates = (p: T): [number, number] | null => {
    const lat = parseRouteCoordinate(p.latitude);
    const lng = parseRouteCoordinate(p.longitude);
    return lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  };
  const toCell = ([lat, lng]: [number, number]): [number, number, number] => {
    const latRad = lat * Math.PI / 180;
    const lngRad = lng * Math.PI / 180;
    return [Math.floor(Math.cos(latRad) * Math.cos(lngRad) / cellSize),
      Math.floor(Math.cos(latRad) * Math.sin(lngRad) / cellSize),
      Math.floor(Math.sin(latRad) / cellSize)];
  };

  const wantedSet = new Set(wantedIds);
  const grid = new Map<string, Array<{ point: T; coords: [number, number] }>>();
  // Index only eligible nearby-category candidates, not result-only base points.
  for (const p of candidatePoints) {
    if (!Array.isArray(p.categoryIds) || !p.categoryIds.some(id => wantedSet.has(String(id)))) continue;
    const coords = coordinates(p);
    if (!coords) continue;
    const key = toCell(coords).join(':');
    const bucket = grid.get(key);
    const item = { point: p, coords };
    if (bucket) bucket.push(item);
    else grid.set(key, [item]);
  }

  const scorePoint = (p: T) => {
    const coords = coordinates(p);
    if (!coords) return 0;
    const [lat, lng] = coords;
    const [cx, cy, cz] = toCell(coords);
    const found = new Set<string>();

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
          if (!bucket) continue;
          for (const { point: q, coords: [qLat, qLng] } of bucket) {
            if (q === p || (p.id != null && q.id === p.id)) continue;
            if (haversineKm(lat, lng, qLat, qLng) > proximityKm) continue;
            const ids = Array.isArray(q?.categoryIds) ? q.categoryIds : [];
            for (const id of ids) {
              if (wantedSet.has(String(id))) found.add(String(id));
            }
            if (found.size === wantedSet.size) return found.size;
          }
        }
      }
    }

    return found.size;
  };

  return list
    .map((p) => ({ ...p, __presetScore: scorePoint(p) }))
    .sort((a, b) => {
      const sa = Number((a as Record<string, unknown>).__presetScore) || 0;
      const sb = Number((b as Record<string, unknown>).__presetScore) || 0;
      if (sb !== sa) return sb - sa;
      // Пины без имени (#3161): стабильный порядок при равном счёте — по id.
      return Number(a?.id) - Number(b?.id);
    });
};

/**
 * Нормализация строки поиска и индекса (#3132): регистр, лишние пробелы и
 * «ё» → «е», чтобы «озеро» находило «Озеро», а «елка» — «Ёлка». Индекс
 * собирается один раз при нормализации точки, запрос — на каждом вводе.
 */
export const normalizePointSearchText = (value: unknown): string =>
  String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
