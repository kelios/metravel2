import { useTranslation } from '@/i18n/LocaleProvider';
import { resolveSupportedLocale } from '@/i18n/config';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import ModernFilters from '@/components/listTravel/ModernFilters';
import { useListTravelFilters } from '@/components/listTravel/hooks/useListTravelFilters';
import { useRandomTravelData } from '@/components/listTravel/hooks/useListTravelData';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { deduplicateTravels, normalizeApiResponse } from '@/components/listTravel/utils/listTravelHelpers';
import { buildFacetCounts, buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups';
import { getModernFiltersActiveCount } from '@/components/listTravel/filters/filterSelectionDefaults';
import type { FilterState } from '@/components/listTravel/filters/types';
import { fetchAllFiltersOptimized } from '@/api/miscOptimized';
import { fetchTravelFacets } from '@/api/travelListQueries';
import { queryKeys } from '@/api/queryKeys';
import { queryConfigs } from '@/utils/reactQueryConfig';
import type { Travel } from '@/types/types';
import type { FilterOptions } from '@/components/listTravel/utils/listTravelTypes';
import { translate as i18nT } from '@/i18n'
import { countryCodeOf, countryDisplayName, localizeCountryNameList } from '@/utils/countryDisplayName'
import { useUnseenRoulette } from './useUnseenRoulette';


type FilterGroup = Parameters<typeof ModernFilters>[0]['filterGroups'][number];

const RESULT_SIZE = 3;
const SPIN_DURATION_MS = 900;
// Failsafe: если refetch случайных путешествий зависнет (сеть/ретраи), не держим
// кнопку «Подбираем…» вечно — по таймауту откатываемся на уже загруженные travels.
const REFETCH_TIMEOUT_MS = 8000;

const STRING_ARRAY_FIELDS = [
  'categories',
  'categoryTravelAddress',
  'transports',
  'companions',
  'complexity',
  'month',
  'over_nights_stay',
] as const;

function shuffle(items: Travel[]): Travel[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function toCountryId(raw: unknown): number | null {
  const id = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(id) ? id : null;
}

// Беларусь + Польша как страны по умолчанию, если пользователь не выбрал страну.
function pickDefaultCountryIds(countries: unknown): number[] {
  if (!Array.isArray(countries)) return [];

  let belarusId: number | null = null;
  let polandId: number | null = null;

  for (const entry of countries) {
    const country = entry as Record<string, unknown>;
    const name = String(
      country?.title_ru ?? country?.name ?? country?.title ?? '',
    ).toLowerCase();
    const code = countryCodeOf(country as { country_code?: string | null });
    const id = toCountryId(country?.country_id ?? country?.id ?? country?.pk);
    if (id == null) continue;
    if (belarusId == null && (code === 'BY' || name.includes('беларус') || name.includes('belarus'))) {
      belarusId = id;
    }
    if (polandId == null && (code === 'PL' || name.includes('польш') || name.includes('poland'))) {
      polandId = id;
    }
  }

  const ids: number[] = [];
  if (belarusId != null) ids.push(belarusId);
  if (polandId != null && polandId !== belarusId) ids.push(polandId);
  return ids;
}

export function useRoulette() {
  const { i18n } = useTranslation();
  const lang = resolveSupportedLocale([i18n.resolvedLanguage, i18n.language]);
  const owner = useQueryOwner();
  const { data: rawOptions, isLoading: filtersLoading } = useQuery({
    queryKey: queryKeys.filterOptions(lang),
    queryFn: ({ signal }) => fetchAllFiltersOptimized({ signal, lang }),
    ...queryConfigs.static,
  });

  const options: FilterOptions | undefined = useMemo(() => {
    if (!rawOptions) return undefined;
    const transformed: FilterOptions = { countries: rawOptions.countries };

    STRING_ARRAY_FIELDS.forEach((field) => {
      const value = (rawOptions as Record<string, unknown>)[field];
      if (!Array.isArray(value)) return;
      transformed[field] = value.map((item: unknown) => {
        if (item && typeof item === 'object' && 'id' in item && 'name' in item) {
          return { id: String(item.id), name: String(item.name) };
        }
        return { id: String(item), name: String(item) };
      });
    });

    return transformed;
  }, [rawOptions]);

  // Дефолтные страны берём из того же словаря, которым набит фильтр рулетки
  // (`/countriesforsearch/` — страны, по которым реально есть маршруты). Полный
  // справочник `/countries/` здесь не нужен: 234 записи против 32 приезжали
  // только ради двух id, а Беларусь и Польша есть и в словаре фильтра.
  const defaultCountries = useMemo(
    () => pickDefaultCountryIds(options?.countries),
    [options?.countries],
  );

  const { filter, queryParams, resetFilters, onSelect } = useListTravelFilters({
    options,
    isMeTravel: false,
    isExport: false,
    isTravelBy: false,
    userId: null,
  });

  const [allCountries, setAllCountries] = useState(false);
  const rouletteQueryParams = useMemo(() => {
    const params = { ...queryParams };
    const hasCountry = Array.isArray(params.countries) && params.countries.length > 0;
    if (!allCountries && !hasCountry && defaultCountries.length > 0) {
      params.countries = defaultCountries;
    }
    return params;
  }, [queryParams, defaultCountries, allCountries]);

  // #2375: панель фильтров и переключение чипов читают тот же выбор стран, что
  // уходит в запрос. Раньше `filter.countries` оставался пустым, пока в запрос
  // подставлялись Беларусь и Польша, — на desktop страны по умолчанию стояли
  // неотмеченными, хотя выдача считалась по ним.
  const effectiveFilter = useMemo(() => {
    const hasCountry = Array.isArray(filter.countries) && filter.countries.length > 0;
    if (allCountries || hasCountry || defaultCountries.length === 0) return filter;
    return { ...filter, countries: defaultCountries };
  }, [filter, defaultCountries, allCountries]);

  // Выбор по умолчанию для панели: страны по умолчанию не считаются активным
  // фильтром, кнопка «Очистить» появляется только при отклонении от него.
  const defaultFilter = useMemo(
    () => (defaultCountries.length > 0 ? { countries: defaultCountries } : {}),
    [defaultCountries],
  );

  const { data: facetsData, isFetching: resultsLoading, isError: resultsError } = useQuery({
    queryKey: [...queryKeys.rouletteTravelFacets(rouletteQueryParams), owner],
    queryFn: ({ signal }) =>
      fetchTravelFacets('', rouletteQueryParams, { signal, suppressErrors: true }),
    enabled: Boolean(options),
    staleTime: 30 * 1000,
  });

  const facetCounts = useMemo(
    () => buildFacetCounts(facetsData?.facets),
    [facetsData?.facets],
  );

  const totalCount = facetsData?.total;
  const web = Platform.OS === 'web';
  const [unseenMode, setUnseenMode] = useState(false);
  const unseen = useUnseenRoulette(unseenMode, owner, rouletteQueryParams);
  const { spin: spinUnseen, reset: resetUnseen } = unseen;
  const confirmedCount = web && !resultsLoading && !resultsError ? totalCount : undefined;
  const resultLimit = Math.min(RESULT_SIZE, confirmedCount ?? RESULT_SIZE);
  const poolEmpty = confirmedCount === 0;
  const scopeKey = JSON.stringify(web ? [owner, rouletteQueryParams, unseenMode] : [owner, unseenMode]);
  const scope = useMemo(() => ({ key: scopeKey }), [scopeKey]);
  const currentScope = useRef(scope);
  currentScope.current = scope;

  const filterGroups = useMemo<FilterGroup[]>(
    () =>
      buildTravelFilterGroups({
        options,
        facetCounts,
        selectedFilters: effectiveFilter,
        includeSort: false,
        hideCountries: false,
        countryLabel: (country) => countryDisplayName(country, lang),
      }),
    [options, facetCounts, effectiveFilter, lang],
  );

  // #2431: mobile-счётчик и общий сброс считают отклонение от выбора по
  // умолчанию тем же предикатом, что «Очистить» в панели desktop (#2382):
  // подставленные Беларусь и Польша выбором пользователя не являются.
  const activeFiltersCount = useMemo(
    () => getModernFiltersActiveCount(effectiveFilter as FilterState, defaultFilter as Partial<FilterState>),
    [effectiveFilter, defaultFilter],
  );

  // #3585 / #4132: страны пула рядом с компасом. Подпись берётся из
  // `country_code` словаря `/countriesforsearch/`; без кода остаётся `title_ru`.
  const poolCountriesLabel = useMemo(() => {
    const countryIds = (rouletteQueryParams.countries as number[] | undefined) || [];
    const countryList = options?.countries || [];
    if (countryIds.length === 0 || countryList.length === 0) return null;
    const names = countryIds
      .map((id) => countryList.find((c) => String(c.country_id ?? c.id) === String(id)))
      .map((c) => (c ? countryDisplayName(c, lang) : ''))
      .filter(Boolean);
    if (names.length === 0) return null;
    const shown = names.slice(0, 2).join(', ');
    return names.length > 2
      ? i18nT('home:components.roulette.useRoulette.value1_i_esche_value2_6f94ef8e', { value1: shown, value2: names.length - 2 })
      : shown;
  }, [rouletteQueryParams, options, lang]);

  const filtersSummary = useMemo(() => {
    const countryIds = (rouletteQueryParams.countries as number[] | undefined) || [];
    const countryList = options?.countries || [];

    if (countryIds.length > 0 && countryList.length > 0) {
      // Подпись страны — `country_code` того же словаря, что и группа «Страны».
      const first = countryList.find(
        (c) => String(c.country_id ?? c.id) === String(countryIds[0]),
      );
      const firstName = first ? countryDisplayName(first, lang) : '';
      if (firstName) {
        return countryIds.length > 1
          ? i18nT('home:components.roulette.useRoulette.value1_i_esche_value2_6f94ef8e', { value1: String(firstName), value2: countryIds.length - 1 })
          : String(firstName);
      }
    }

    return activeFiltersCount > 0 ? i18nT('home:components.roulette.useRoulette.vybrano_value1_b84424f7', { value1: activeFiltersCount }) : i18nT('home:components.roulette.useRoulette.bez_filtrov_d6910ca1');
  }, [rouletteQueryParams, options, activeFiltersCount, lang]);

  const {
    data: travels,
    isLoading,
    isFetching,
    isEmpty,
    refetch,
  } = useRandomTravelData({
    queryParams: rouletteQueryParams,
    search: '',
    isQueryEnabled: false,
  });

  const [spinningScope, setSpinningScope] = useState<typeof scope | null>(null);
  const spinning = spinningScope === scope;
  const [selection, setSelection] = useState<{ scope: typeof scope; ids: Travel['id'][] } | null>(null);
  const result = useMemo(() => {
    const present = (travel: Travel): Travel => {
      const source = typeof travel.countryName === 'string' ? travel.countryName : '';
      const localized = localizeCountryNameList(source, options?.countries, lang);
      if (!source || localized === source) return travel;
      return { ...travel, countryName: localized };
    };
    if (unseenMode) return unseen.results.map(present);
    if (selection?.scope !== scope) return [];
    if (!web) {
      return selection.ids.flatMap((id) => (travels ?? []).filter((travel) => travel.id === id).map(present));
    }

    return selection.ids.flatMap((id) => {
      const travel = travels?.find((item) => item.id === id);
      return travel ? [present(travel)] : [];
    }).slice(0, resultLimit);
  }, [scope, selection, resultLimit, travels, web, options?.countries, lang, unseenMode, unseen.results]);
  const [emptySpinScope, setEmptySpinScope] = useState<typeof scope | null>(null);
  const spinEpochRef = useRef(0);
  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setSelection(null);
    setEmptySpinScope(null);
    setSpinningScope(null);
    return () => {
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    };
  }, [scope]);

  const handleSpin = useCallback(async () => {
    if (currentScope.current !== scope) return;
    if (unseenMode) {
      if (!filtersLoading) await spinUnseen();
      return;
    }
    if (spinning || poolEmpty) return;
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    const spinEpoch = ++spinEpochRef.current;
    setSpinningScope(scope);
    setEmptySpinScope(null);

    let pool: Travel[] = web ? deduplicateTravels(travels || []) : travels || [];
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('roulette-refetch-timeout')),
          REFETCH_TIMEOUT_MS,
        );
      });
      const { data } = await Promise.race([refetch(), timeoutPromise]);
      const pages = (data as { pages?: unknown[] } | undefined)?.pages || [];
      if (pages.length > 0) {
        const items = pages.flatMap((page) => normalizeApiResponse(page).items || []);
        pool = deduplicateTravels(items as Travel[]);
      }
    } catch {
      // таймаут или сетевая ошибка — оставляем уже загруженные travels,
      // спин всё равно завершится (spinning сбросится ниже).
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (!mountedRef.current || currentScope.current !== scope || spinEpochRef.current !== spinEpoch) return;

    if (pool.length === 0) {
      setSelection(null);
      if (web) setEmptySpinScope(scope);
      setSpinningScope(null);
      return;
    }

    const next = shuffle(pool).slice(0, resultLimit);
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    spinTimerRef.current = setTimeout(() => {
      if (!mountedRef.current || currentScope.current !== scope || spinEpochRef.current !== spinEpoch) return;
      setSelection({ scope, ids: next.map((travel) => travel.id) });
      setSpinningScope(null);
    }, SPIN_DURATION_MS);
  }, [spinning, poolEmpty, travels, refetch, scope, resultLimit, web, unseenMode, spinUnseen, filtersLoading]);

  const handleClearAll = useCallback(() => {
    resetUnseen();
    if (web) {
      spinEpochRef.current += 1;
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
      setAllCountries(false);
      setEmptySpinScope(null);
      setSpinningScope(null);
    }
    resetFilters();
    setSelection(null);
  }, [resetFilters, web, resetUnseen]);

  const handleFilterChange = useCallback(
    (groupKey: string, optionId: string) => {
      const current: string[] = ((effectiveFilter as Record<string, unknown>)[groupKey] as unknown[] | undefined || [])
        .map((v) => String(v));
      const id = String(optionId);
      const nextValues = current.includes(id)
        ? current.filter((v) => v !== id)
        : [...current, id];
      if (web && groupKey === 'countries') setAllCountries(nextValues.length === 0);
      onSelect(groupKey, nextValues);
    },
    [effectiveFilter, onSelect, web],
  );

  const showLoading = filtersLoading || (!unseenMode && !web && (isLoading || isFetching));
  const toggleUnseenMode = useCallback(() => {
    if (currentScope.current !== scope) return;
    resetUnseen();
    spinEpochRef.current += 1;
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    setSelection(null);
    setSpinningScope(null);
    setUnseenMode(value => !value);
  }, [resetUnseen, scope]);

  const handleResetGroup = useCallback((groupKey: string, values: string[]) => {
    if (groupKey === 'countries') setAllCountries(false);
    onSelect(groupKey, values);
  }, [onSelect]);

  const handleAllCountries = useCallback(() => {
    setAllCountries(true);
    onSelect('countries', []);
  }, [onSelect]);

  return {
    filter: effectiveFilter,
    defaultFilter,
    filterGroups,
    filtersSummary: allCountries ? i18nT('shared:app.tabs.roulette.pool_all_countries') : filtersSummary,
    poolCountriesLabel: allCountries ? i18nT('shared:app.tabs.roulette.pool_all_countries') : poolCountriesLabel,
    allCountries,
    handleAllCountries,
    poolEmpty: !unseenMode && poolEmpty,
    noRollResult: !unseenMode && web && emptySpinScope === scope,
    resultLimit: unseenMode ? RESULT_SIZE : resultLimit,
    confirmedCount: unseenMode ? undefined : confirmedCount,
    unseenMode, toggleUnseenMode, resetUnseen,
    unseenRemaining: unseen.remaining, unseenSeenCount: unseen.seen.length,
    unseenCap: unseen.cap, unseenExhausted: unseen.exhausted, unseenBlocked: unseen.blocked, unseenError: unseen.error,
    activeFiltersCount,
    travels,
    totalCount,
    resultsLoading,
    resultsError,
    isEmpty: unseenMode ? false : isEmpty,
    isLoading,
    isFetching,
    filtersLoading,
    result,
    spinning: unseenMode ? unseen.pending : spinning,
    handleSpin,
    handleClearAll,
    handleFilterChange,
    handleResetGroup,
    showLoading,
    onSelect,
  };
}

export { useRoulette as useRouletteLogic };
