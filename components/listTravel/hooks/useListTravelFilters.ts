import { normalizeVerifiedTrackSelection } from '@/utils/catalogVerifiedTrack'
import { normalizeDurationRange } from '@/utils/catalogDurationRange'
/**
 * Кастомный хук для управления фильтрами
 * Вынесена логика фильтров для переиспользования и тестирования
 */

import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { catalogRadiusCityKey, catalogRadiusWire, normalizeCatalogRadius, normalizeCatalogRadiusCity } from '@/utils/catalogCityRadius';
import type { DepartureOrigin } from '@/utils/departureOrigin';
import type { FilterState, FilterOptions } from '../utils/listTravelTypes';
import { INITIAL_FILTER, BELARUS_ID } from '../utils/listTravelConstants';
import { buildTravelQueryParams, mapCategoryNamesToIds } from '@/utils/filterQuery';
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection';
import { normalizeCatalogSortValue, withDistanceSortOrigin, type DistanceSortOrigin } from '../utils/catalogSort';

export interface UseListTravelFiltersProps {
  options?: FilterOptions;
  isMeTravel: boolean;
  isSuperuser?: boolean;
  isExport: boolean;
  isTravelBy: boolean;
  userId: string | null;
  user_id?: string;
  initialFilter?: FilterState;
  /**
   * #2903: точка отсчёта для `sort=distance` (позиция с уже выданным доступом,
   * иначе Минск). Без неё сервер сам считает от Минска.
   */
  distanceOrigin?: DistanceSortOrigin | null;
  selectedRadiusCity?: DepartureOrigin | null;
  radiusEnabled?: boolean;
  /** The current URL update echoes our own complete catalog state. */
  acknowledgeInitialFilter?: boolean;
}

export interface UseListTravelFiltersReturn {
  filter: FilterState;
  queryParams: Record<string, any>;
  hasNamedCategoryFilters: boolean;
  initialFilterApplied: boolean;
  setFilter: (filter: FilterState) => void;
  resetFilters: () => void;
  onSelect: (field: string, value: any) => void;
  applyFilter: (filter: FilterState) => void;
  handleToggleCategory: (categoryName: string) => void;
}

const serializeFilterState = (value?: FilterState) => {
  const source = value ?? INITIAL_FILTER;
  const normalized: Record<string, unknown> = {};
  Object.keys(source)
    .sort()
    .forEach((key) => {
      const raw = (source as any)[key];
      if (Array.isArray(raw)) {
        normalized[key] = [...raw];
        return;
      }
      normalized[key] = raw;
    });
  return JSON.stringify(normalized);
};

const isMeaningfulString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const extractCategoryNames = (categories?: Array<string | number>): string[] => {
  if (!categories?.length) {
    return [];
  }
  return categories.filter((value): value is string => {
    if (!isMeaningfulString(value)) {
      return false;
    }
    const numericCandidate = Number(value.trim());
    return Number.isNaN(numericCandidate);
  });
};

const extractNumericCategoryIds = (categories?: Array<string | number>): number[] => {
  if (!categories?.length) {
    return [];
  }

  return categories
    .map((value) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
      if (isMeaningfulString(value)) {
        const parsed = Number(value.trim());
        if (Number.isFinite(parsed)) {
          return parsed;
        }
      }
      return null;
    })
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
};

/**
 * ✅ АРХИТЕКТУРА: Хук для управления фильтрами
 * 
 * Логика:
 * - Управление состоянием фильтров
 * - Нормализация queryParams
 * - Обработка изменений фильтров
 * - Сброс фильтров
 * - Подсчет категорий с количеством
 */
export function useListTravelFilters({
  options,
  isMeTravel,
  isSuperuser,
  isExport,
  isTravelBy,
  userId,
  user_id,
  initialFilter,
  distanceOrigin, selectedRadiusCity, radiusEnabled = false, acknowledgeInitialFilter = false,
}: UseListTravelFiltersProps): UseListTravelFiltersReturn {
  const initialSignature = serializeFilterState(initialFilter);
  const [filterState, setFilterState] = useState(() => ({
    value: initialFilter ?? INITIAL_FILTER,
    appliedInitial: initialSignature,
  }));
  const filter = filterState.value;
  const setFilter = useCallback((update: FilterState | ((previous: FilterState) => FilterState)) => {
    setFilterState(previous => {
      const value = typeof update === 'function' ? update(previous.value) : update;
      return value === previous.value ? previous : { ...previous, value };
    });
  }, []);
  const initialFilterApplied = filterState.appliedInitial === initialSignature;

  // The actual filter value and its acknowledged URL signature must advance
  // together. A local replaceState echo is already applied, not a new edit.
  useEffect(() => {
    setFilterState(previous => {
      if (previous.appliedInitial === initialSignature) return previous;
      return { appliedInitial: initialSignature,
        value: acknowledgeInitialFilter ? previous.value : initialFilter ?? INITIAL_FILTER };
    });
  }, [initialFilter, initialSignature, acknowledgeInitialFilter]);

  // A URL radius may arrive before the city store hydrates. Only retire it
  // after its exact city has been observed, or the explicit picker clears it.
  // This also catches external store changes that bypass the picker.
  const boundCityKey = catalogRadiusCityKey(filter.radius_origin);
  const selectedCityKey = catalogRadiusCityKey(selectedRadiusCity);
  const observedBoundCity = useRef<string | null>(null);
  useEffect(() => {
    if (!boundCityKey || !filter.max_distance_km) { observedBoundCity.current = null; return; }
    if (selectedCityKey === boundCityKey) { observedBoundCity.current = boundCityKey; return; }
    if (observedBoundCity.current !== boundCityKey) return;
    observedBoundCity.current = null;
    setFilter(prev => {
      if (catalogRadiusCityKey(prev.radius_origin) !== boundCityKey) return prev;
      const { max_distance_km: _limit, radius_origin: _city, ...rest } = prev;
      return rest;
    });
  }, [boundCityKey, selectedCityKey, filter.max_distance_km, setFilter]);

  // Имена в deep link преобразуем в ID сразу при получении справочников.
  // Один и тот же patch нужен запросу в текущем рендере и состоянию чипов.
  const filterCategories = filter.categories;
  const filterCategoryAddress = filter.categoryTravelAddress;
  const { categoryPatch, hasNamedCategoryFilters } = useMemo(() => {
    const categoryPatch: Partial<FilterState> = {};
    let hasNamedCategoryFilters = false;
    for (const [key, values, optionList] of [
      ['categories', filterCategories, options?.categories],
      ['categoryTravelAddress', filterCategoryAddress, options?.categoryTravelAddress],
    ] as const) {
      const names = extractCategoryNames(values);
      if (!names.length) continue;
      hasNamedCategoryFilters = true;
      const mappedIds = mapCategoryNamesToIds(names, optionList);
      if (mappedIds.length) {
        categoryPatch[key] = Array.from(new Set([...extractNumericCategoryIds(values), ...mappedIds]));
      }
    }
    return { categoryPatch, hasNamedCategoryFilters };
  }, [filterCategories, filterCategoryAddress, options?.categories, options?.categoryTravelAddress]);

  useEffect(() => {
    if (Object.keys(categoryPatch).length) {
      setFilter((prev) => prev === filter ? { ...prev, ...categoryPatch } : prev);
    }
  }, [categoryPatch, filter, setFilter]);

  const queryParams = useMemo(() => {
    const { max_distance_km, radius_origin, ...ordinaryFilter } = filter;
    const params = buildTravelQueryParams({ ...ordinaryFilter, ...categoryPatch }, {
      isMeTravel,
      isSuperuser,
      isExport,
      isTravelBy,
      belarusId: BELARUS_ID,
      userId,
      routeUserId: user_id,
    });
    
    const cleaned: Record<string, any> = {};
    Object.keys(params)
      .sort()
      .forEach(key => {
        const value = params[key];
        // Пропускаем пустые значения
        if (value === undefined || value === null || value === '') {
          return;
        }
        if (Array.isArray(value) && value.length === 0) {
          return;
        }
        cleaned[key] = value;
      });
    
    const result = withDistanceSortOrigin(cleaned, distanceOrigin);
    const radius = radiusEnabled ? catalogRadiusWire(max_distance_km, radius_origin) : {};
    if (!radius.max_distance_km) return result;
    // Do not mix the rounded automatic/GPS sorting coordinates with the exact selected city.
    return { ...result, ...radius, ...(result.sort === 'distance' ? { lat: radius.from_lat, lng: radius.from_lng } : {}) };
  }, [filter, categoryPatch, isMeTravel, isSuperuser, isExport, isTravelBy, userId, user_id, distanceOrigin, radiusEnabled]);

  const resetFilters = useCallback(() => {
    setFilter(INITIAL_FILTER);
  }, [setFilter]);

  const onSelect = useCallback((field: string, rawValue: any) => {
    if (field === 'max_distance_km') {
      const limit = normalizeCatalogRadius(rawValue);
      setFilter(prev => {
        const city = radiusEnabled ? normalizeCatalogRadiusCity(prev.radius_origin ?? selectedRadiusCity) : null;
        if (!limit && !prev.max_distance_km && !prev.radius_origin) return prev;
        const { max_distance_km: _old, radius_origin: _origin, ...rest } = prev;
        return limit && city ? { ...rest, max_distance_km: limit, radius_origin: city } : rest;
      });
      return;
    }
    // #2903: «По релевантности» — клиентский вариант без `sort` в запросе.
    const value = field === 'sort' ? normalizeCatalogSortValue(rawValue) : field === 'content_locale' ? normalizeContentLocaleSelection(rawValue) : field === 'duration_range' ? normalizeDurationRange(rawValue) : field === 'has_verified_track' ? normalizeVerifiedTrackSelection(rawValue) : rawValue;
    setFilter((prev) => {
      // Если значение пустое, удаляем ключ из фильтра
      if (value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0)) {
        const newFilter = { ...prev };
        delete newFilter[field as keyof FilterState];
        return newFilter;
      }
      const next = { ...prev, [field]: value };
      if (field === 'allAuthorsUnpublishedOnly' && value === true) {
        delete next.draftsOnly;
        delete next.publishedOnly;
        delete next.moderation;
      }
      if (field === 'moderation' && value !== undefined && value !== null) {
        delete next.allAuthorsUnpublishedOnly;
        delete next.draftsOnly;
        delete next.publishedOnly;
      }
      if (field === 'draftsOnly' && value === true) {
        delete next.allAuthorsUnpublishedOnly;
        delete next.publishedOnly;
        delete next.moderation;
      }
      if (field === 'publishedOnly' && value === true) {
        delete next.allAuthorsUnpublishedOnly;
        delete next.draftsOnly;
        delete next.moderation;
      }
      return next;
    });
  }, [selectedRadiusCity, radiusEnabled, setFilter]);

  const applyFilter = useCallback((newFilter: FilterState) => {
    const cleaned: FilterState = {};
    Object.entries(newFilter).forEach(([key, value]) => {
      if (key === 'max_distance_km' || key === 'radius_origin') return;
      if (key === 'has_verified_track') {
        const verified = normalizeVerifiedTrackSelection(value);
        if (verified !== undefined) cleaned.has_verified_track = verified;
        return;
      }
      if (key === 'duration_range') {
        const ranges = normalizeDurationRange(value);
        if (ranges.length) cleaned.duration_range = ranges;
        return;
      }
      if (key === 'content_locale') {
        const locales = normalizeContentLocaleSelection(value);
        if (locales.length) cleaned.content_locale = locales;
        return;
      }
      if (key === 'year') {
        // Год должен быть строкой и не пустой
        if (value && typeof value === 'string' && value.trim() !== '') {
          cleaned[key as keyof FilterState] = value.trim() as any;
        }
        // Если год пустой или undefined, не добавляем его в cleaned (будет удален из состояния)
        return;
      }
      
      if (value === undefined || value === null || value === "") {
        // Не добавляем пустые значения
      } else if (Array.isArray(value) && value.length === 0) {
        // Не добавляем пустые массивы
      } else {
        cleaned[key as keyof FilterState] = value as any;
      }
    });
    setFilter(cleaned);
  }, [setFilter]);

  const handleToggleCategory = useCallback((categoryName: string) => {
    const currentCategories = filter.categories || [];
    const categoryOption = options?.categories?.find((option) => option.name === categoryName);
    const categoryId = categoryOption ? Number(categoryOption.id) : null;
    const isSelected = currentCategories.some((category) => {
      if (category === categoryName) return true;
      if (categoryId === null || !Number.isFinite(categoryId)) return false;
      return Number(category) === categoryId;
    });
    const newCategories = isSelected
      ? currentCategories.filter((category): category is string | number => {
          if (category === categoryName) return false;
          if (categoryId === null || !Number.isFinite(categoryId)) return true;
          return Number(category) !== categoryId;
        })
      : [...currentCategories, categoryId !== null && Number.isFinite(categoryId) ? categoryId : categoryName];
    onSelect('categories', newCategories);
  }, [filter.categories, onSelect, options?.categories]);

  return {
    filter,
    queryParams,
    hasNamedCategoryFilters,
    initialFilterApplied,
    setFilter,
    resetFilters,
    onSelect,
    applyFilter,
    handleToggleCategory,
  };
}
