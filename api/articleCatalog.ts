import type { Article } from '@/types/types';
import { devError } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { unwrapPaginated } from '@/api/clientResponse';
import { getApiOriginConfig } from '@/api/apiOriginConfig';
import { translate as i18nT } from '@/i18n';
import { fetchPublicWithSession } from '@/api/publicFetchWithSession';

// Keep the list-only transport independent of article detail/offline storage.
const { baseUrl: URLAPI } = getApiOriginConfig();

export const LONG_TIMEOUT = 30000; // 30 секунд для тяжелых запросов

export const GET_ARTICLES = `${URLAPI}/articles/`;

// #2130/#2134: статьи читаются с сессией, иначе бэк не применит фильтр блокировок
// автора (`articles/views.py:107`); общий помощник — `api/publicFetchWithSession.ts`.
export const fetchArticlesWithSession = (
  url: string,
  signal: AbortSignal | undefined,
  timeout: number,
): Promise<Response> => fetchPublicWithSession(url, { signal }, timeout);

export const fetchArticles = async (
  page: number,
  itemsPerPage: number,
  urlParams: Record<string, unknown>,
  options?: { signal?: AbortSignal; throwOnError?: boolean },
): Promise<{ data: Article[]; total: number }> => {
  try {
    const signal = options?.signal;
    const whereObject: Record<string, unknown> = {
      ...urlParams,
    };

    if (urlParams?.moderation === undefined && urlParams?.publish === undefined) {
      whereObject.publish = 1;
      whereObject.moderation = 1;
    }
    if (urlParams?.publish !== undefined) {
      whereObject.publish = urlParams.publish;
    }
    if (urlParams?.moderation !== undefined) {
      whereObject.moderation = urlParams.moderation;
    }

    const params = new URLSearchParams({
      page: (page + 1).toString(),
      perPage: itemsPerPage.toString(),
      where: JSON.stringify(whereObject),
    }).toString();

    const urlArticles = `${GET_ARTICLES}?${params}`;
    const res = await fetchArticlesWithSession(urlArticles, signal, LONG_TIMEOUT);
    if (!res.ok) {
      if (res.status === 404) {
        return { data: [], total: 0 };
      }
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      if (options?.throwOnError) throw err;
      return { data: [], total: 0 };
    }
    const result = await safeJsonParse<unknown>(res, []);

    // Единый разбор конверта: bare array | `{items|results|data}` со счётчиком
    // `total`→`count`. Раньше здесь читались только Laravel-ключи `data`/`total`,
    // и это была последняя точка FE, блокировавшая канонизацию пагинации на бэке.
    const { items, total } = unwrapPaginated<Article>(result);
    return { data: items, total };
  } catch (e: unknown) {
    devError('Error fetching Articles:', e);
    if (e instanceof Error && e.name === 'AbortError') {
      if (options?.throwOnError) throw e;
      return { data: [], total: 0 };
    }
    if (options?.throwOnError) {
      throw new Error(i18nT('errorsStatic:api.articles.loadListFailed'));
    }
    return { data: [], total: 0 };
  }
};
