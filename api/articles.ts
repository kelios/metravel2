import { normalizeArticleRouteParam as normalizeParamValue } from '@/utils/articleRouteParam';
export { extractArticleIdFromParam } from '@/utils/articleRouteParam';
import { Article } from '@/types/types';
import { devError } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { ARTICLE_PAGE_SIZE, findArticleBySlugFallback, type ArticleCandidateSearch } from '@/api/articleSlugFallback';
import { readEnvelopeTotal, unwrapList } from '@/api/clientResponse';
import { fetchPublicWithSession } from '@/api/publicFetchWithSession';
import { translate as i18nT } from '@/i18n';
import { onlineManager } from '@tanstack/react-query';
import { isRecoverablePublicStaleError } from '@/utils/publicStaleCache';
import { readArticleOffline, saveArticleOffline } from '@/services/offline/articleOfflineAdapter';

import { GET_ARTICLES, LONG_TIMEOUT, fetchArticlesWithSession } from '@/api/articleCatalog';
export { fetchArticles } from '@/api/articleCatalog';

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

type ArticleSlugResolverResponse = {
  id?: unknown;
  slug?: unknown;
  canonical_url?: unknown;
  status?: unknown;
  item?: unknown;
};

const fetchArticleFallbackCandidates: ArticleCandidateSearch = async (query, page, signal, remainingMs) => {
  const params = new URLSearchParams({
    page: String(page),
    perPage: String(ARTICLE_PAGE_SIZE),
    where: JSON.stringify({ publish: 1, moderation: 1 }),
    query,
  });
  // Each lookup counts as one actual request, including on 401 / local proxy 502.
  const res = await fetchPublicWithSession(`${GET_ARTICLES}?${params}`, { signal }, remainingMs, { retry: false });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await safeJsonParse<unknown>(res, null);
  const rec = asRecord(payload);
  if (!Array.isArray(payload) && ![rec.items, rec.results, rec.data].some(Array.isArray)) {
    throw new Error('Invalid article list');
  }
  const total = readEnvelopeTotal(payload);
  if (('total' in rec || 'count' in rec) && (total === null || !Number.isSafeInteger(total) || total < 0)) {
    throw new Error('Invalid article count');
  }
  return { items: unwrapList<Article>(payload), total, next: rec.next ?? rec.next_page_url };
};

/** Passive offline caching must not turn a successfully fetched article into
 * a read failure. Explicit pinned saves still use the strict transaction
 * directly and report storage errors to their caller. */
async function rememberFetchedArticle(article: Article, routeParam: string | number, signal?: AbortSignal): Promise<void> {
  if (!article.id) return;
  if (signal?.aborted) throw Object.assign(new Error('Article read canceled'), { name: 'AbortError' });
  try {
    await saveArticleOffline(article, { routeParam, signal });
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
    devError('Passive article cache could not be updated');
  }
  if (signal?.aborted) throw Object.assign(new Error('Article read canceled'), { name: 'AbortError' });
}

type ArticleReadOptions = { signal?: AbortSignal; throwOnError?: boolean; assertCurrent?: () => void };

export const fetchArticle = async (
  id: number,
  options?: ArticleReadOptions
): Promise<Article> => {
  if (!onlineManager.isOnline()) {
    const cached = await readArticleOffline(id);
    if (cached) return cached;
    if (options?.throwOnError) throw new Error('OFFLINE_CONTENT_NOT_SAVED');
    return {} as Article;
  }

  try {
    const res = await fetchArticlesWithSession(`${GET_ARTICLES}${id}/`, options?.signal, 10000);
    if (!res.ok) {
      const err = Object.assign(new Error(`HTTP ${res.status}: ${res.statusText}`), { status: res.status });
      if (options?.throwOnError) throw err;
      return {} as Article;
    }
    const article = await safeJsonParse<Article>(res, {} as Article);
    options?.assertCurrent?.();
    if (article?.id) await rememberFetchedArticle(article, id, options?.signal);
    return article;
  } catch (e: unknown) {
    devError('Error fetching Article:', e);
    if (e instanceof Error && e.name === 'AbortError') {
      if (options?.throwOnError) throw e;
      return {} as Article;
    }
    if (options?.throwOnError && e instanceof Error && 'status' in e && [404, 410].includes(Number(e.status))) throw e;
    if (isRecoverablePublicStaleError(e)) {
      const cached = await readArticleOffline(id);
      if (cached) return cached;
    }
    if (options?.throwOnError) {
      throw new Error(i18nT('errorsStatic:api.articles.loadOneFailed'));
    }
    return {} as Article;
  }
};

export const fetchArticleBySlug = async (
  slug: string,
  options?: ArticleReadOptions
): Promise<Article> => {
  const normalizedSlug = normalizeParamValue(String(slug || '')).replace(/^\/+|\/+$/g, '');
  if (!normalizedSlug) {
    throw new Error(i18nT('errorsStatic:api.articles.emptySlug'));
  }

  if (!onlineManager.isOnline()) {
    const cached = await readArticleOffline(normalizedSlug);
    if (cached) return cached;
    if (options?.throwOnError) throw new Error('OFFLINE_CONTENT_NOT_SAVED');
    return {} as Article;
  }

  const safeSlug = encodeURIComponent(normalizedSlug);
  let canonicalTerminal = false;

  try {
    const resolverRes = await fetchArticlesWithSession(
      `${GET_ARTICLES}resolve-slug/${safeSlug}/`,
      options?.signal,
      LONG_TIMEOUT
    );

    if (resolverRes.ok) {
      const resolved = await safeJsonParse<ArticleSlugResolverResponse>(resolverRes, {});
      const item = asRecord(resolved?.item);
      if (Object.keys(item).length > 0) {
        const article = item as Article;
        options?.assertCurrent?.();
        if (article.id) await rememberFetchedArticle(article, normalizedSlug, options?.signal);
        return article;
      }

      const resolvedId = Number(resolved?.id);
      if (Number.isFinite(resolvedId) && resolvedId > 0) {
        options?.assertCurrent?.();
        return fetchArticle(resolvedId, options);
      }
    }

    if (resolverRes.status === 404) {
      // Only the exact legacy endpoint can supersede an authoritative miss.
      canonicalTerminal = true;
      options?.assertCurrent?.();
      const directRes = await fetchArticlesWithSession(
        `${GET_ARTICLES}by-slug/${safeSlug}/`,
        options?.signal,
        10000
      );

      if (directRes.ok) {
        const article = await safeJsonParse<Article>(directRes, {} as Article);
        options?.assertCurrent?.();
        if (article.id) await rememberFetchedArticle(article, normalizedSlug, options?.signal);
        return article;
      }

      const isMissing = directRes.status === 404 || directRes.status === 410;
      const notFoundError = Object.assign(new Error(isMissing
        ? i18nT('errorsStatic:api.articles.notFoundBySlug', { slug: normalizedSlug })
        : i18nT('errorsStatic:api.articles.loadOneFailed')), { status: directRes.status });
      if (options?.throwOnError) {
        throw notFoundError;
      }
      return {} as Article;
    }

    if ([401, 403, 410].includes(resolverRes.status)) {
      canonicalTerminal = true;
      throw Object.assign(new Error(resolverRes.status === 410
        ? i18nT('errorsStatic:api.articles.notFoundBySlug', { slug: normalizedSlug })
        : i18nT('errorsStatic:api.articles.loadOneFailed')), { status: resolverRes.status });
    }
    throw new Error(`HTTP ${resolverRes.status}: ${resolverRes.statusText}`);
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
    if (canonicalTerminal) {
      if (options?.throwOnError) {
        if (e instanceof Error && 'status' in e) throw e;
        throw new Error(i18nT('errorsStatic:api.articles.loadOneFailed'));
      }
      return {} as Article;
    }
    if (isRecoverablePublicStaleError(e)) {
      const cached = await readArticleOffline(normalizedSlug);
      if (cached) return cached;
    }
  }

  try {
    const fallbackArticle = await findArticleBySlugFallback(normalizedSlug, (...args) => {
      options?.assertCurrent?.();
      return fetchArticleFallbackCandidates(...args);
    }, options?.signal);
    options?.assertCurrent?.();
    if (fallbackArticle && fallbackArticle.id) {
      await rememberFetchedArticle(fallbackArticle, normalizedSlug, options?.signal);
      return fallbackArticle;
    }
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
  }

  // The canonical service failed. An incomplete/ambiguous search cannot prove a 404.
  if (options?.throwOnError) throw new Error(i18nT('errorsStatic:api.articles.loadOneFailed'));
  return {} as Article;
};
