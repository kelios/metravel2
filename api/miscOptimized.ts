import { fetchAllCountries, fetchFilters, fetchFiltersCountry } from '@/api/misc';
import { getActiveLocale, resolveSupportedLocale } from '@/i18n';
import { readThroughAuthVerification } from '@/utils/authTransition';
import type { FilterCountryOption, FilterDictionaries, Filters } from '@/types/types';
import { DictionaryRequestCache, type DictionaryLoadOptions } from './dictionaryRequestCache';

// A single production cache, independent from screens and React Query callers.
const dictionaryCache = new DictionaryRequestCache();
export const captureFiltersRefreshBoundary = (): number => dictionaryCache.captureBoundary();

/**
 * Словарь фильтров путешествия (`/getFiltersTravel/`).
 *
 * `force` нужен визарду: категории точек заводятся в админке во время работы
 * автора, а без обхода TTL-кэша и HTTP-кэша браузера новая категория не видна
 * до получаса (см. `fetchFilters` и BE-задачу #1436).
 */
export const fetchFiltersOptimized = (
  options?: DictionaryLoadOptions,
): Promise<FilterDictionaries> => {
  const lang = resolveSupportedLocale([options?.lang ?? getActiveLocale()]);
  return dictionaryCache.loadFilters(
    lang,
    ({ forceRefresh }) =>
      readThroughAuthVerification(() =>
        fetchFilters({ lang, throwOnError: true, ...(forceRefresh ? { forceRefresh: true } : null) })),
    options,
  );
};

/**
 * Страны для фильтра поиска (`/countriesforsearch/`) — только те, по которым
 * реально есть маршруты (32 записи против 234). Не путать с
 * {@link fetchAllCountriesOptimized}: это словарь фильтра, а не справочник.
 */
export const fetchFiltersCountryOptimized = (
  options?: { signal?: AbortSignal },
): Promise<FilterCountryOption[]> =>
  dictionaryCache.loadCountries(
    'search',
    () => readThroughAuthVerification(() => fetchFiltersCountry({ throwOnError: true })),
    options,
  );

/**
 * Полный справочник стран (`/countries/`, 234 записи). Нужен там, где страну
 * выбирают, а не фильтруют по ней: визард путешествия и статистика профиля.
 */
export const fetchAllCountriesOptimized = (
  options?: { signal?: AbortSignal },
): Promise<FilterCountryOption[]> =>
  dictionaryCache.loadCountries(
    'all',
    () => readThroughAuthVerification(() => fetchAllCountries({ throwOnError: true })),
    options,
  );

/** Фильтры вместе со странами поиска — один вызов для каталога и рулетки. */
export const fetchAllFiltersOptimized = (options?: { signal?: AbortSignal; lang?: string }): Promise<Filters> => {
  const lang = resolveSupportedLocale([options?.lang ?? getActiveLocale()]);
  return dictionaryCache.loadAllFilters(
    lang,
    async () => {
      const [base, countries] = await Promise.all([
        fetchFiltersOptimized({ lang }),
        fetchFiltersCountryOptimized(),
      ]);
      return { ...base, countries };
    },
    options,
  );
};

// Функция для очистки кэша (полезна для отладки)
export const clearFiltersCache = () => {
  dictionaryCache.reset();
};
