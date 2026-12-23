import { useTranslation } from '@/i18n/LocaleProvider';
import { resolveSupportedLocale } from '@/i18n/config';
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { captureFiltersRefreshBoundary, fetchAllCountriesOptimized, fetchFiltersOptimized } from '@/api/miscOptimized';
import { POINT_CATEGORY_DICTIONARY_REFRESH_EVENT } from '@/utils/pointCategoryDictionaryQuery';
import { initialTravelFiltersMachine, travelFiltersReducer, hasTravelFilterRequest, isTravelFiltersLoading } from './travelFiltersMachine';

export interface TravelFilters {
  categories: Array<{ id: string; name: string }>;
  transports: Array<{ id: string; name: string }>;
  companions: Array<{ id: string; name: string }>;
  complexity: Array<{ id: string; name: string }>;
  month: Array<{ id: string; name: string }>;
  over_nights_stay: Array<{ id: string; name: string }>;
  categoryTravelAddress: Array<{ id: string; name: string }>;
  countries: Array<{
    country_id: string;
    title_ru: string;
    title_en?: string;
    title?: string;
    name?: string;
    country_code?: string;
    code?: string;
    iso2?: string;
    iso?: string;
    alpha2?: string;
    alpha_2?: string;
    ISO3166_1_alpha2?: string;
  }>;
}

/** Only server dictionaries may supply selectable taxonomy IDs and labels. */
export function initFilters(countries: TravelFilters['countries'] = []): TravelFilters {
  return {
    categories: [], transports: [], companions: [], complexity: [], month: [],
    over_nights_stay: [], categoryTravelAddress: [], countries,
  };
}

function unwrapArrayCandidate(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    if (Array.isArray(rec.results)) return rec.results;
    if (Array.isArray(rec.data)) return rec.data;
    if (Array.isArray(rec.items)) return rec.items;
  }
  return [];
}

export function normalizeTravelCategories(raw: unknown): Array<{ id: string; name: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const id =
          rec.id ??
          rec.value ??
          rec.category_id ??
          rec.pk ??
          idx;
        const name =
          rec.name ??
          rec.name_ru ??
          rec.title_ru ??
          rec.title ??
          rec.text ??
          String(id);
        return { id: String(id), name: String(name) };
      }
      return { id: String(idx), name: String(item) };
    })
    .filter(Boolean);
}

function normalizeIdNameList(raw: unknown): Array<{ id: string; name: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const id = rec.id ?? rec.value ?? rec.pk ?? idx;
        const name = rec.name ?? rec.title ?? rec.text ?? String(id);
        return { id: String(id), name: String(name) };
      }
      return { id: String(idx), name: String(item) };
    })
    .filter(Boolean);
}

function normalizeCountries(raw: unknown): Array<{
  country_id: string;
  title_ru: string;
  title_en?: string;
  title?: string;
  name?: string;
  country_code?: string;
  code?: string;
  iso2?: string;
  iso?: string;
  alpha2?: string;
  alpha_2?: string;
  ISO3166_1_alpha2?: string;
}> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== 'object') {
        return {
          country_id: String(idx),
          title_ru: String(item ?? ''),
        };
      }
      const rec = item as Record<string, unknown>;
      const id =
        rec.country_id ??
        rec.id ??
        rec.pk ??
        rec.value ??
        idx;
      const titleRu =
        rec.title_ru ??
        rec.name_ru ??
        rec.name ??
        rec.title ??
        rec.title_en ??
        rec.text ??
        '';
      const titleEn =
        rec.title_en ??
        rec.title ??
        rec.name_en ??
        rec.name ??
        '';
      const countryCode =
        rec.country_code ??
        rec.code ??
        rec.iso2 ??
        rec.iso ??
        rec.alpha2 ??
        rec.alpha_2 ??
        rec.ISO3166_1_alpha2 ??
        '';
      const normalizedCode = countryCode ? String(countryCode).trim().toUpperCase() : '';
      return {
        country_id: String(id),
        title_ru: String(titleRu),
        title_en: titleEn ? String(titleEn) : undefined,
        title: rec.title ? String(rec.title) : undefined,
        name: rec.name ? String(rec.name) : undefined,
        country_code: normalizedCode || undefined,
        code: normalizedCode || undefined,
        iso2: normalizedCode || undefined,
        iso: normalizedCode || undefined,
        alpha2: normalizedCode || undefined,
        alpha_2: normalizedCode || undefined,
        ISO3166_1_alpha2: normalizedCode || undefined,
      };
    })
    .filter(Boolean);
}

export function normalizeCategoryTravelAddress(raw: unknown): Array<{ id: string; name: string }> {
  const arr = unwrapArrayCandidate(raw);
  return arr
    .map((item, idx) => {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        const id =
          rec.id ??
          rec.value ??
          rec.category_id ??
          rec.pk ??
          idx;
        const name =
          rec.name ??
          rec.name_ru ??
          rec.title_ru ??
          rec.title ??
          rec.text ??
          String(id);
        return { id: String(id), name: String(name) };
      }
      return { id: String(item), name: String(item) };
    })
    .filter(Boolean);
}

/** Как часто вход на шаг с точками имеет право дёрнуть словарь мимо кэшей. */
const POINT_CATEGORIES_REFRESH_INTERVAL = 60 * 1000;
const useCommittedLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface UseTravelFiltersOptions {
  loadOnMount?: boolean;
  currentStep?: number;
}

export function useTravelFilters(options: UseTravelFiltersOptions = {}) {
  const { loadOnMount = true, currentStep } = options;
  
  const { i18n } = useTranslation();
  const locale = resolveSupportedLocale([i18n.resolvedLanguage, i18n.language]);
  const [machine, setMachine] = useState(() => initialTravelFiltersMachine(locale, initFilters(), loadOnMount));
  // Synchronous transitions are required before dispatching an actual request:
  // two commands in one event tick must see the same lifecycle generation.
  const currentMachine = useRef(machine);
  const mountedRef = useRef(true);
  const transition = useCallback((action: Parameters<typeof travelFiltersReducer>[1]) => {
    const previous = currentMachine.current;
    const next = travelFiltersReducer(previous, action);
    if (next !== previous) {
      currentMachine.current = next;
      if (mountedRef.current) setMachine(next);
    }
    return next;
  }, []);
  // A speculative React render must not alter the committed request owner.
  // Derive an empty localized view immediately, then advance the generation
  // in the commit layout phase before any new passive load effect dispatches.
  const state = machine.locale === locale ? machine : travelFiltersReducer(machine, {
    type:'locale',locale,data:initFilters(machine.data.countries),expectedBoot:loadOnMount,
  });
  useCommittedLayoutEffect(() => {
    const current=currentMachine.current;
    if(current.locale!==locale) transition({type:'locale',locale,data:initFilters(current.data.countries),expectedBoot:loadOnMount});
  }, [locale,loadOnMount,transition]);
  const { data: filters, error, generation } = state;
  const isLoading = isTravelFiltersLoading(state);
  const inScope = useCallback(() => mountedRef.current && currentMachine.current.generation === generation, [generation]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFilters = useCallback(async () => {
    const previous = currentMachine.current;
    if (!inScope() || previous.statuses.boot === 'ready' || hasTravelFilterRequest(previous,'boot')) return;
    const id = previous.nextId;
    transition({type:'start',resource:'boot',visible:true});
    try {
      // Preserve the atomic initial dictionary+country publication. A failing
      // bootstrap cannot replace an already refreshed point dictionary.
      const [filtersData, countryData] = await Promise.all([
        fetchFiltersOptimized({ lang: locale }),
        fetchAllCountriesOptimized(),
      ]);
      if (!inScope()) return;
      transition({type:'boot',generation,id,data:{
        categories:normalizeTravelCategories(filtersData?.categories || []),
        transports:normalizeIdNameList(filtersData?.transports || []),
        companions:normalizeIdNameList(filtersData?.companions || []),
        complexity:normalizeIdNameList(filtersData?.complexity || []),
        month:normalizeIdNameList(filtersData?.month || []),
        over_nights_stay:normalizeIdNameList(filtersData?.over_nights_stay || []),
        categoryTravelAddress:normalizeCategoryTravelAddress(filtersData?.categoryTravelAddress || []),
        countries:normalizeCountries(countryData),
      }});
    } catch (err) {
      const problem = err instanceof Error ? err : new Error('Failed to load filters');
      if (inScope()) {
        transition({type:'error',generation,id,error:problem});
        console.error('Error loading filters:',problem);
      }
    } finally {
      if (inScope()) transition({type:'finish',generation,id});
    }
  }, [inScope, generation, locale, transition]);

  /**
   * Догрузка словаря категорий точек.
   *
   * `force` обходит TTL-кэш `api/miscOptimized` и HTTP-кэш браузера. `silent`
   * не трогает общий `isLoading`, чтобы не дёргать скелет поля стран.
   */
  const refetchPointCategories = useCallback(async (
    refetchOptions?: {
      force?: boolean;
      silent?: boolean;
      afterRequestSequence?: number;
      signal?: AbortSignal;
    },
  ) => {
    const afterRequestSequence = refetchOptions?.afterRequestSequence;
    const signal = refetchOptions?.signal;
    const previous = currentMachine.current;
    if (!inScope() || signal?.aborted || (hasTravelFilterRequest(previous,'point') && afterRequestSequence === undefined)) return;
    const silent = refetchOptions?.silent === true;
    const force = refetchOptions?.force === true;
    const id = previous.nextId;
    transition({type:'start',resource:'point',visible:!silent});
    try {
      if (force && afterRequestSequence === undefined) transition({type:'forced',generation,id,now:Date.now()});
      const filtersData = await fetchFiltersOptimized(afterRequestSequence !== undefined
        ? {
            lang:locale,force:true,afterRequestSequence,signal,
            onRequestStart:(startedAt) => {
              if (inScope() && !signal?.aborted) transition({type:'forced',generation,id,now:startedAt});
            },
          }
        : {lang:locale,...(force?{force:true}:{})});
      if (!inScope() || signal?.aborted) return;
      transition({type:'point',generation,id,data:normalizeCategoryTravelAddress(filtersData?.categoryTravelAddress || [])});
    } catch(err) {
      if (inScope() && !signal?.aborted) {
        transition({type:'error',generation,id,error:err instanceof Error?err:new Error('Failed to load point categories')});
        console.error('Error refetching point categories:',err);
      }
    } finally {
      if(inScope()) transition({type:'finish',generation,id});
    }
  }, [inScope,generation,locale,transition]);

  const isPointStep = currentStep === 2 || currentStep === 3;
  useEffect(() => {
    if (!isPointStep || Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') return;

    let away = false;
    let returnController: AbortController | undefined;
    const leave = () => {
      away = true;
      returnController?.abort();
    };
    const refreshFromReturn = () => {
      if (document.visibilityState === 'hidden') return;
      away = false;
      returnController?.abort();
      returnController = new AbortController();
      void refetchPointCategories({
        force: true,
        silent: true,
        afterRequestSequence: captureFiltersRefreshBoundary(),
        signal: returnController.signal,
      });
    };
    const resume = () => {
      if (!away) return;
      refreshFromReturn();
    };
    const isWindowFocusTarget = (event: Event) => (
      event.target === window || event.target === document
    );
    const onBlur = (event: FocusEvent) => { if (isWindowFocusTarget(event)) leave(); };
    const onFocus = (event: FocusEvent) => { if (isWindowFocusTarget(event)) resume(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') leave();
      else resume();
    };
    const onPageShow = (event: Event) => {
      if (!('persisted' in event) || !(event as { persisted?: boolean }).persisted) return;
      away = true;
      resume();
    };
    const onPickerOpen = () => {
      refreshFromReturn();
    };

    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener(POINT_CATEGORY_DICTIONARY_REFRESH_EVENT, onPickerOpen);
    return () => {
      returnController?.abort();
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener(POINT_CATEGORY_DICTIONARY_REFRESH_EVENT, onPickerOpen);
    };
  }, [isPointStep, refetchPointCategories]);

  const refetchCountries = useCallback(async () => {
    if (!inScope()) return;
    const id=currentMachine.current.nextId;
    transition({type:'start',resource:'countries',visible:true});
    try {
      const countries = await fetchAllCountriesOptimized();
      if(inScope()) transition({type:'countries',generation,id,data:normalizeCountries(countries)});
    } catch(err) {
      if(inScope()) {
        transition({type:'error',generation,id,error:err instanceof Error?err:new Error('Failed to load countries')});
        console.error('Error refetching countries:',err);
      }
    } finally {
      if(inScope()) transition({type:'finish',generation,id});
    }
  }, [inScope,generation,transition]);

  useEffect(() => {
    if (loadOnMount) {
      loadFilters();
    }
  }, [loadOnMount, loadFilters]);

  // Вход на шаг с точками = момент, когда автор выбирает категории точек.
  // На каждый вход тянем словарь мимо кэшей, но не чаще раза в минуту —
  // это и есть TTL, который прод задумывал для браузера (nginx `max-age=60`).
  useEffect(() => {
    if (!inScope()) return;
    const isPointStep = currentStep === 2 || currentStep === 3;

    if (!isPointStep) {
      transition({type:'step',resource:'point',step:null});
      return;
    }

    if (currentMachine.current.pointStep === currentStep) return;

    // Вход на шаг отмечаем ДО троттлинга: иначе шаг, пропущенный по окну в 60
    // секунд, оставался бы «непосещённым», а следующий возврат на предыдущий
    // шаг навсегда упирался бы в ранний выход выше и словарь не обновлялся бы
    // уже никогда.
    transition({type:'step',resource:'point',step:currentStep});

    const hasPointCats =
      !!filters?.categoryTravelAddress && filters.categoryTravelAddress.length > 0;
    const now = Date.now();
    const throttled =
      hasPointCats && now - currentMachine.current.lastForced < POINT_CATEGORIES_REFRESH_INTERVAL;

    if (throttled) return;

    // Список уже показан — обновляем молча, без спиннера.
    refetchPointCategories({ force: true, silent: hasPointCats });
  }, [currentStep, filters?.categoryTravelAddress, refetchPointCategories, inScope, transition]);

  useEffect(() => {
    if (!inScope()) return;
    if (currentStep !== 2) {
      transition({type:'step',resource:'countries',step:null});
      return;
    }

    const hasCountries = !!filters?.countries && filters.countries.length > 0;

    if (hasCountries || currentMachine.current.countryStep === currentStep) return;

    transition({type:'step',resource:'countries',step:currentStep});
    refetchCountries();
  }, [currentStep, filters?.countries, refetchCountries, inScope, transition]);

  return useMemo(() => ({
    filters,
    isLoading,
    error,
    loadFilters,
    refetchPointCategories,
    refetchCountries,
  }), [filters, isLoading, error, loadFilters, refetchPointCategories, refetchCountries]);
}
