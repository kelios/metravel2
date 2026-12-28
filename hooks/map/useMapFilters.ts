import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { logError } from '@/utils/logger';
import {
  loadMapFilterValues,
  saveMapFilterValues,
  type MapFilterValues,
  type StorageLike,
} from '@/utils/mapFiltersStorage';
import { fetchFiltersMap, type MapFiltersResponse } from '@/api/map';
import { DEFAULT_RADIUS_KM, RADIUS_OPTIONS } from '@/constants/mapConfig';
import { translate as i18nT } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { hasUnresolvedCategoryId, resolveMapCategorySelection, type MapCategoryDictionaryState } from '@/utils/mapCategorySelection'
import { normalizePlaceRequestId } from '@/utils/placeRequestCreateIntent';
import { isPlaceRequestsPilotEnabled } from '@/utils/placeRequestsConfig';
import { isMapUrlSyncPath, readMapUrlState, repairMapUrlRadius, type MapUrlState } from './useMapUrlStateSync';


export interface FiltersData {
  /**
   * Словарь категорий путешествий (`where.categories`). `/api/filterformap/` его
   * не отдаёт, поэтому на карте он пуст — не путать со словарём типов мест.
   */
  categories: { id: string; name: string }[];
  /**
   * Единственный словарь чипов «тип места»: имя чипа → ID для сервера.
   * `localizedName` — только подпись на языке интерфейса (#3864); ключ — `name`.
   */
  categoryTravelAddress: MapPointCategory[];
  categoryDictionaryState?: MapCategoryDictionaryState;
  staleUrlCategoryIds?: string[];
  /**
   * Словарь не загрузился, и ID категории из ссылки нечем сопоставить с местами: пустая
   * карта здесь — сбой, а не «ничего не нашлось» (#4820). Вызов повторяет загрузку.
   */
  retryCategoryDictionary?: () => void;
  radius: { id: string; name: string }[];
  address: string;
}

export type MapPointCategory = { id: string; name: string; localizedName?: string };

const DEFAULT_FILTER_VALUES: MapFilterValues = {
  categories: [],
  categoryTravelAddress: [],
  radius: String(DEFAULT_RADIUS_KM),
  address: '',
  searchQuery: '',
};

function getWebStorage(): StorageLike | null {
  if (Platform.OS !== 'web') return null;
  if (typeof localStorage === 'undefined') return null;
  return localStorage;
}

function normalizeCategory(cat: unknown): MapPointCategory | null {
  if (cat == null) return null;

  const rec = cat && typeof cat === 'object' ? (cat as Record<string, unknown>) : null;
  const name =
    typeof cat === 'string'
      ? cat
      : rec?.name ??
        rec?.name_ru ??
        rec?.title_ru ??
        rec?.title ??
        rec?.text ??
        rec?.value;
  const realId =
    rec?.id ??
    rec?.value ??
    rec?.category_id ??
    rec?.pk;

  const normalizedName = String(name ?? cat ?? '').trim();
  if (!normalizedName) return null;

  const localizedName = typeof rec?.localized_name === 'string' ? rec.localized_name.trim() : '';

  // Без реального ID имя остаётся ключом: позиционный индекс выдавался бы за ID
  // чужой категории и уходил серверу. Нечисловой id resolver не выдаёт за backend-ID.
  return {
    id: String(realId ?? normalizedName),
    name: normalizedName,
    ...(localizedName ? { localizedName } : {}),
  };
}

/**
 * Единственный источник словаря чипов «тип места» карты (#2374). Живой
 * `/api/filterformap/` отдаёт его под ключом `categories`; legacy-ключ
 * `categoryTravelAddress` дочитывается только как fallback. Дубли по ID и имени
 * схлопываются, чтобы resolver получал однозначное имя или URL ID → ID.
 */
export function resolveMapPointCategoryDictionary(
  data: Partial<MapFiltersResponse> | null | undefined,
): MapPointCategory[] {
  const raw = [
    ...(Array.isArray(data?.categories) ? data.categories : []),
    ...(Array.isArray(data?.categoryTravelAddress) ? data.categoryTravelAddress : []),
  ];
  const seen = new Set<string>();
  const dictionary: MapPointCategory[] = [];
  raw.forEach((cat) => {
    const normalized = normalizeCategory(cat);
    if (!normalized) return;
    const nameKey = normalized.name.toLowerCase();
    if (seen.has(`id:${normalized.id}`) || seen.has(`name:${nameKey}`)) return;
    seen.add(`id:${normalized.id}`);
    seen.add(`name:${nameKey}`);
    dictionary.push(normalized);
  });
  return dictionary;
}

export interface UseMapFiltersOptions {
  initialCategories?: string[];
  initialRadius?: string;
  initialRadiusToken?: string;
  /** #3567: текст «Что ищем» из адреса (`search`); localStorage его не хранит. */
  initialSearchQuery?: string;
  /** Только открытая web-карта читает адрес при переходах без размонтирования. */
  syncIncomingUrl?: boolean;
}

/**
 * Хук для управления фильтрами карты.
 * Загружает доступные фильтры с сервера и сохраняет выбранные значения в localStorage.
 * URL-параметры (initialCategories, initialRadius) имеют приоритет над localStorage.
 */
export function useMapFilters({
  initialCategories,
  initialRadius,
  initialRadiusToken,
  initialSearchQuery,
  syncIncomingUrl,
}: UseMapFiltersOptions = {}) {
  const webStorage = useMemo(() => getWebStorage(), []);
  const locale = useLocaleRevision();
  const incomingRouterKey = JSON.stringify([initialRadius, initialRadiusToken, initialSearchQuery, initialCategories]);
  const appliedRouterKey = useRef<string | null>(null);
  const [urlCategoryTokens, setUrlCategoryTokens] = useState(initialCategories ?? []);
  const [restoredUrlState, setRestoredUrlState] = useState<MapUrlState | null>(null);

  const [filters, setFilters] = useState<FiltersData>({
    categories: [],
    categoryTravelAddress: [],
    categoryDictionaryState: 'loading',
    radius: [...RADIUS_OPTIONS],
    address: '',
  });

  const [filterValues, setFilterValues] = useState<MapFilterValues>(() => {
    const stored = webStorage ? loadMapFilterValues(webStorage) : DEFAULT_FILTER_VALUES;
    // Карта всегда открывается БЕЗ активных фильтров контента: категории/адрес/
    // поиск НЕ восстанавливаем из localStorage. Иначе выбранные в прошлой сессии
    // категории (напр. «Город», «Пещера») «залипают» и выглядят как фильтр,
    // который пользователь не ставил, — вплоть до «в этой области ничего не
    // нашлось». Из хранилища переносим только настройки, не скрывающие контент:
    // радиус (всегда имеет значение и показан отдельной кнопкой), режим
    // транспорта и последний режим (radius/route). URL-параметры имеют приоритет.
    return {
      ...DEFAULT_FILTER_VALUES,
      radius: stored.radius,
      transportMode: stored.transportMode,
      lastMode: stored.lastMode,
      searchQuery: initialSearchQuery ?? '',
      // URL IDs and legacy names use the point-type channel. Preserve every
      // token until the dictionary can resolve it, including loading/error.
      ...(initialCategories?.length
        ? { categoryTravelAddress: initialCategories }
        : {}),
      ...(initialRadius ? { radius: initialRadius } : {}),
    };
  });

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onPopState = () => {
      const { pathname, search } = window.location;
      const params = new URLSearchParams(search);
      const placeRequestId = isPlaceRequestsPilotEnabled() ? normalizePlaceRequestId(params.get('place_request_id')) : null;
      const isMap = isMapUrlSyncPath(pathname) && !placeRequestId;
      if (isMap && params.has('radius')) repairMapUrlRadius(params.get('radius')!);
      setRestoredUrlState(isMap ? readMapUrlState(params) : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!syncIncomingUrl || Platform.OS !== 'web' || typeof window === 'undefined') {
      appliedRouterKey.current = null;
      return;
    }
    if (!restoredUrlState && initialRadiusToken !== undefined) repairMapUrlRadius(initialRadiusToken);
    if (!restoredUrlState && appliedRouterKey.current === incomingRouterKey) return;
    appliedRouterKey.current = incomingRouterKey;

    // Expo commits app navigation before updating browser history. On Back or
    // Forward, however, the selected browser entry contains any local edits
    // written via replaceState without updating Expo's route params.
    const { radius, search, categories } = restoredUrlState ?? {
      radius: initialRadius,
      search: initialSearchQuery,
      categories: initialCategories,
    };
    if (restoredUrlState) setRestoredUrlState(null);
    if (!radius && !search && !categories) return;
    setUrlCategoryTokens(categories ?? []);
    const tokens = resolveMapCategorySelection(categories, filters.categoryTravelAddress).tokens;
    setFilterValues((previous) => {
      const nextRadius = radius ?? previous.radius;
      const nextSearch = search ?? '';
      const sameTypes = tokens.length === previous.categoryTravelAddress.length
        && tokens.every((token, index) => token === previous.categoryTravelAddress[index]);
      if (nextRadius === previous.radius && nextSearch === previous.searchQuery && sameTypes) return previous;
      return { ...previous, radius: nextRadius, searchQuery: nextSearch, categoryTravelAddress: tokens };
    });
  }, [filters.categoryTravelAddress, incomingRouterKey, initialCategories, initialRadius, initialRadiusToken, initialSearchQuery, restoredUrlState, syncIncomingUrl]);

  const [loadAttempt, setLoadAttempt] = useState(0);
  const retryLoadFilters = useCallback(() => setLoadAttempt((attempt) => attempt + 1), []);

  // Загрузка фильтров с сервера; подписи словаря зависят от языка (#3864), поэтому
  // смена языка перезапрашивает его, а выбор остаётся на тех же русских ключах.
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const loadFilters = async () => {
      setIsLoading(true);
      setError(null);
      // Повтор после сбоя — снова загрузка, а не пустая выдача (#4820).
      setFilters((previous) => previous.categoryDictionaryState === 'error'
        ? { ...previous, categoryDictionaryState: 'loading' }
        : previous);

      try {
        // Без throwOnError сбой приходит пустым словарём и неотличим от «категории
        // больше нет»: действующие ID из ссылки назывались устаревшими (#4820).
        const data = await fetchFiltersMap({ signal: controller.signal, lang: locale, throwOnError: true });

        if (!isMounted) return;

        const dictionary = resolveMapPointCategoryDictionary(data);
        setFilters({
          categories: [],
          categoryTravelAddress: dictionary,
          categoryDictionaryState: 'ready',
          radius: [...RADIUS_OPTIONS],
          address: '',
        });
        setFilterValues((previous) => ({
          ...previous,
          categoryTravelAddress: resolveMapCategorySelection(previous.categoryTravelAddress, dictionary).tokens,
        }));
      } catch (err) {
        if (isMounted) {
          logError(err, { scope: 'map', step: 'loadFilters' });
          setFilters((previous) => ({ ...previous, categoryDictionaryState: 'error' }));
          setError(i18nT('map:hooks.map.useMapFilters.ne_udalos_zagruzit_filtry_4d480f39'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadFilters();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [locale, loadAttempt]);

  // Сохранение значений фильтров в localStorage
  useEffect(() => {
    if (!webStorage) return;
    saveMapFilterValues(webStorage, filterValues);
  }, [filterValues, webStorage]);

  const handleFilterChange = useCallback(
    <K extends keyof MapFilterValues>(field: K, value: MapFilterValues[K]) => {
      if (field === 'categoryTravelAddress' && Array.isArray(value)) {
        setUrlCategoryTokens(previous => previous.filter(token => (value as string[]).includes(token)));
      }
      setFilterValues((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  // Обёртка для FiltersPanel (принимает unknown)
  const handleFilterChangeForPanel = useCallback(
    (field: string, value: unknown) => {
      if (field === 'categories' && Array.isArray(value) && value.every((v) => typeof v === 'string')) {
        handleFilterChange('categories', value);
        return;
      }

      if (field === 'categoryTravelAddress' && Array.isArray(value) && value.every((v) => typeof v === 'string')) {
        handleFilterChange('categoryTravelAddress', value);
        return;
      }

      if (field === 'radius' && typeof value === 'string') {
        handleFilterChange('radius', value);
        return;
      }

      if (field === 'address' && typeof value === 'string') {
        handleFilterChange('address', value);
        return;
      }

      if (field === 'searchQuery' && typeof value === 'string') {
        handleFilterChange('searchQuery', value);
        return;
      }

    },
    [handleFilterChange]
  );

  const resetFilters = useCallback(() => {
    setUrlCategoryTokens([]);
    setFilterValues(DEFAULT_FILTER_VALUES);
  }, []);

  // Classify only numeric tokens originating in the URL and only after the
  // authoritative dictionary has loaded. Keep them applied until explicit removal.
  const filtersWithStaleUrlCategories = useMemo(() => {
    const selection = resolveMapCategorySelection(filterValues.categoryTravelAddress, filters.categoryTravelAddress);
    const unresolved = new Set(selection.unresolvedTokens);
    const staleUrlCategoryIds = !isLoading && filters.categoryDictionaryState === 'ready'
      ? [...new Set(urlCategoryTokens)].filter(token => /^\d+$/.test(token) && unresolved.has(token))
      : [];
    const dictionaryFailed = filters.categoryDictionaryState === 'error' && hasUnresolvedCategoryId(selection);
    return {
      ...filters,
      staleUrlCategoryIds,
      retryCategoryDictionary: dictionaryFailed ? retryLoadFilters : undefined,
    };
  }, [filterValues.categoryTravelAddress, filters, isLoading, retryLoadFilters, urlCategoryTokens]);

  return useMemo(() => ({
    filters: filtersWithStaleUrlCategories,
    filterValues,
    isLoading,
    error,
    handleFilterChange,
    handleFilterChangeForPanel,
    resetFilters,
  }), [
    filtersWithStaleUrlCategories,
    filterValues,
    isLoading,
    error,
    handleFilterChange,
    handleFilterChangeForPanel,
    resetFilters,
  ]);
}
