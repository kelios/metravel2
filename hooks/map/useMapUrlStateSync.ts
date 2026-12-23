import { useEffect } from 'react';
import { Platform } from 'react-native';
import { DEFAULT_RADIUS_KM } from '@/constants/mapDefaults';
import { parseMapRadiusInput } from '@/utils/mapRadiusInput';
export { MAX_MAP_URL_RADIUS_KM } from '@/utils/mapRadiusInput';

/**
 * #3567: условия карты в адресе /map — ссылка воспроизводит ту же выдачу.
 *
 * Ключи: `radius` (км, включая значение по умолчанию), `search` (текст «Что ищем», тот же
 * ключ, что у каталога), `categories` (типы мест через запятую: ID словаря, а
 * для неизвестного словарю токена — его имя). Город отправления живёт в
 * `from`/`from_lat`/`from_lng` и принадлежит `useDepartureOriginUrlSync`.
 * Остальные параметры (`lat`/`lng`/`placeId`/`focusPlace`/`place_request_id`…)
 * писатель не трогает, неизвестные игнорируются читателем.
 */
const MAX_SEARCH_LENGTH = 200;
const WRITE_DEBOUNCE_MS = 300;
const MAP_PATH_RE = /^\/map\/?$/;
const MAP_FILTER_KEYS = ['radius', 'search', 'categories'] as const;
const PLACE_ANCHOR_KEYS = [
  'lat', 'lng', 'placeId', 'placeTitle', 'placeAddress', 'placeCategory',
  'placeTravelUrl', 'placeTravelId', 'placeSourcePointId', 'placeImageUrl', 'focusPlace',
];

type ParamsLike = URLSearchParams | Record<string, string | string[] | undefined>;

export const isMapUrlSyncPath = (pathname: string): boolean => MAP_PATH_RE.test(pathname);

export type MapUrlState = {
  radius?: string;
  search?: string;
  categories?: string[];
};

const firstValue = (value: string | string[] | null | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? '';

const readParam = (params: ParamsLike, key: string): string =>
  params instanceof URLSearchParams ? params.get(key) ?? '' : firstValue(params[key]);

/** Accept only an explicit, bounded decimal integer; retain legitimate expanded radii. */
export const normalizeMapUrlRadius = (raw: string): string => {
  return parseMapRadiusInput(raw) ?? String(DEFAULT_RADIUS_KM);
};

/** Repair only the current matching map entry, without creating browser history. */
export function repairMapUrlRadius(raw: string): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!isMapUrlSyncPath(url.pathname) || url.searchParams.get('radius') !== raw) return;
  const corrected = normalizeMapUrlRadius(raw);
  if (corrected === raw && url.searchParams.getAll('radius').length === 1) return;
  url.searchParams.set('radius', corrected);
  try {
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Restricted history must not prevent the already normalized filter from loading.
  }
}

/** Условия карты из query: `URLSearchParams` (web) или параметры роутера. */
export function readMapUrlState(params: ParamsLike): MapUrlState {
  const radiusPresent = params instanceof URLSearchParams ? params.has('radius') : params.radius !== undefined;
  const radius = radiusPresent ? normalizeMapUrlRadius(readParam(params, 'radius')) : undefined;
  const search = readParam(params, 'search').trim().slice(0, MAX_SEARCH_LENGTH);
  const categories = readParam(params, 'categories')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  return {
    ...(radius ? { radius } : {}),
    ...(search ? { search } : {}),
    ...(categories.length ? { categories } : {}),
  };
}

const setOrDelete = (params: URLSearchParams, key: string, value: string): boolean => {
  if (value) {
    if (params.get(key) === value && params.getAll(key).length === 1) return false;
    params.set(key, value);
    return true;
  }
  if (!params.has(key)) return false;
  params.delete(key);
  return true;
};

/** Убирает прежнее место из ссылки после явной смены центра карты. */
export function clearMapUrlPlaceAnchor(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!isMapUrlSyncPath(url.pathname) || !PLACE_ANCHOR_KEYS.some((key) => url.searchParams.has(key))) return;
  for (const key of PLACE_ANCHOR_KEYS) url.searchParams.delete(key);
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

/** Имя чипа → ID словаря для адреса; токен вне словаря остаётся как есть. */
function categoryTokensForUrl(
  tokens: readonly string[],
  dictionary: readonly { id: string | number; name: string }[],
): string[] {
  const idByName = new Map<string, string>();
  for (const category of dictionary) {
    const id = String(category?.id ?? '').trim();
    if (category?.name && /^\d+$/.test(id)) idByName.set(category.name.trim().toLowerCase(), id);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tokens) {
    const token = String(raw ?? '').trim();
    if (!token) continue;
    const value = idByName.get(token.toLowerCase()) ?? token;
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

/** Пишет условия карты в query. Возвращает `true`, если адрес изменился. */
export function applyMapStateToSearchParams(
  params: URLSearchParams,
  state: { radius: string; searchQuery?: string; categoryTravelAddress: readonly string[] },
  dictionary: readonly { id: string | number; name: string }[] = [],
): boolean {
  const radius = normalizeMapUrlRadius(String(state.radius ?? ''));
  let changed = setOrDelete(params, 'radius', radius);
  changed = setOrDelete(params, 'search', String(state.searchQuery ?? '').trim().slice(0, MAX_SEARCH_LENGTH)) || changed;
  changed = setOrDelete(params, 'categories', categoryTokensForUrl(state.categoryTravelAddress, dictionary).join(',')) || changed;
  return changed;
}

/**
 * Состояние → адрес через `history.replaceState` (как каталог, #3569): без
 * новой записи истории и без навигации роутера. Только web; на native адреса
 * нет. Чтение при входе — `useMapUrlAnchors` (тот же `readMapUrlState`).
 */
export function useMapUrlStateSync({
  enabled,
  radius,
  searchQuery,
  categoryTravelAddress,
  dictionary,
}: {
  enabled: boolean;
  radius: string;
  searchQuery?: string;
  categoryTravelAddress: readonly string[];
  dictionary: readonly { id: string | number; name: string }[];
}): void {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined' || !window.history) return;
    const scheduledUrl = new URL(window.location.href);
    if (!isMapUrlSyncPath(scheduledUrl.pathname)) return;
    // Ввод в «Что ищем» меняет состояние на каждую букву; Safari ограничивает
    // частоту replaceState, поэтому адрес догоняет состояние после паузы.
    const timer = setTimeout(() => {
      try {
        const url = new URL(window.location.href);
        // За время debounce мог открыться новый адрес, в том числе той же карты.
        if (url.pathname !== scheduledUrl.pathname) return;
        if (MAP_FILTER_KEYS.some((key) => url.searchParams.get(key) !== scheduledUrl.searchParams.get(key))) return;
        if (!applyMapStateToSearchParams(url.searchParams, { radius, searchQuery, categoryTravelAddress }, dictionary)) return;
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // Адрес — удобство, не источник правды: состояние карты остаётся прежним.
      }
    }, WRITE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, radius, searchQuery, categoryTravelAddress, dictionary]);
}
