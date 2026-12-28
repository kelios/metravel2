import type { ApiOptions, MapFiltersResponse } from './contracts';
import { devWarn } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { readThroughAuthVerification } from '@/utils/authTransition';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { DEFAULT_TIMEOUT, GET_FILTER_FOR_MAP } from './transport';
import type { SupportedLocale } from '@/i18n';

/**
 * `lang` (#3864) добавляет `categories[].localized_name` для подписи; `id`/`name`
 * остаются ключами фильтра. Без `lang` бэк отдаёт прежний русский словарь.
 */
export const fetchFiltersMap = async (
  options?: ApiOptions & { lang?: SupportedLocale },
): Promise<MapFiltersResponse> => {
  try {
    const langQuery = options?.lang ? `?lang=${encodeURIComponent(options.lang)}` : '';
    // Публичный анонимный справочник (поимённое исключение geoReadsSession), тот же адрес с ?lang.
    const res = await readThroughAuthVerification(
      () => fetchWithTimeout(GET_FILTER_FOR_MAP + langQuery, { signal: options?.signal, credentials: 'omit' }, DEFAULT_TIMEOUT),
      () => options?.signal?.aborted === true,
    );
    // Возвращаем пустой объект фильтров вместо неправильного типа assertion
    const emptyFilters: MapFiltersResponse = { categories: [] };
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      if (options?.throwOnError) throw err;
      return emptyFilters;
    }
    if (!options?.throwOnError) return await safeJsonParse<MapFiltersResponse>(res, emptyFilters);
    // Оборванное или пустое тело при 200 — тоже отказ, а не подтверждённый пустой словарь (#4820).
    const payload = await safeJsonParse<MapFiltersResponse | null>(res);
    if (!Array.isArray(payload?.categories ?? payload?.categoryTravelAddress)) throw new Error('Map filters payload has no categories');
    return payload as MapFiltersResponse;
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
    devWarn('Error fetching filters:', e);
    const emptyFilters: MapFiltersResponse = { categories: [] };
    if (options?.throwOnError) throw e;
    return emptyFilters;
  }
};
