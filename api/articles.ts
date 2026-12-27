import { normalizeArticleRouteParam as normalizeParamValue } from '@/utils/articleRouteParam';
export { extractArticleIdFromParam } from '@/utils/articleRouteParam';
import { Article } from '@/types/types';
import { devError } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { unwrapList } from '@/api/clientResponse';
import { translate as i18nT } from '@/i18n';
import { onlineManager } from '@tanstack/react-query';
import { isRecoverablePublicStaleError } from '@/utils/publicStaleCache';
import { readArticleOffline, saveArticleOffline } from '@/services/offline/articleOfflineAdapter';

import { GET_ARTICLES, LONG_TIMEOUT, fetchArticlesWithSession } from '@/api/articleCatalog';
export { fetchArticles } from '@/api/articleCatalog';

const ARTICLE_STOPWORDS = new Set([
  'a',
  'i',
  'k',
  'na',
  'o',
  'po',
  's',
  'v',
  'iz',
]);

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

type ArticleSlugResolverResponse = {
  id?: unknown;
  slug?: unknown;
  canonical_url?: unknown;
  status?: unknown;
  item?: unknown;
};

const slugTokenize = (value: string): string[] =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .map((part) => part.trim())
    .filter(Boolean);

const simplifySlugToken = (token: string): string =>
  token
    .replace(/kh/g, 'h')
    .replace(/ii/g, 'i')
    .replace(/yi/g, 'i');

const extractSlugFromArticleUrl = (urlValue: string): string => {
  if (!urlValue) return '';
  try {
    const parsed = new URL(urlValue, 'https://metravel.by');
    const parts = parsed.pathname.split('/').filter(Boolean);
    const articleIndex = parts.findIndex((p) => p === 'article');
    if (articleIndex >= 0 && parts[articleIndex + 1]) {
      return normalizeParamValue(parts[articleIndex + 1]);
    }
    return '';
  } catch {
    const cleaned = String(urlValue).split('?')[0].split('#')[0];
    const parts = cleaned.split('/').filter(Boolean);
    const articleIndex = parts.findIndex((p) => p === 'article');
    if (articleIndex >= 0 && parts[articleIndex + 1]) {
      return normalizeParamValue(parts[articleIndex + 1]);
    }
    return '';
  }
};

const extractArticleSlugCandidate = (article: Article): string => {
  const rec = article as Record<string, unknown>;
  const directSlug = normalizeParamValue(String(rec?.slug || ''));
  if (directSlug) return directSlug;

  const directUrl = String(rec?.url || '');
  const fromUrl = extractSlugFromArticleUrl(directUrl);
  if (fromUrl) return fromUrl;

  return '';
};

const scoreArticleSlugSimilarity = (requestedSlug: string, article: Article): number => {
  const requestedTokens = slugTokenize(requestedSlug)
    .map(simplifySlugToken)
    .filter((token) => !/^\d+$/.test(token));
  if (!requestedTokens.length) return 0;

  const candidateSlug = extractArticleSlugCandidate(article);
  const candidateTokens = slugTokenize(candidateSlug)
    .map(simplifySlugToken)
    .filter((token) => !/^\d+$/.test(token));
  if (!candidateTokens.length) return 0;

  const candidateSet = new Set(candidateTokens);
  const overlap = requestedTokens.reduce((acc, token) => (candidateSet.has(token) ? acc + 1 : acc), 0);
  const overlapRatio = overlap / requestedTokens.length;
  const firstTokenBonus = requestedTokens[0] === candidateTokens[0] ? 0.2 : 0;
  const tailToken = requestedTokens[requestedTokens.length - 1];
  const tailBonus = candidateSet.has(tailToken) ? 0.1 : 0;

  return overlapRatio + firstTokenBonus + tailBonus;
};

const buildArticleFallbackQueries = (slug: string): string[] => {
  const tokens = slugTokenize(slug).filter((token) => !/^\d+$/.test(token));
  if (tokens.length === 0) return [];

  const full = tokens.join(' ');
  const firstThree = tokens.slice(0, 3).join(' ');
  const firstTwo = tokens.slice(0, 2).join(' ');
  const firstToken = tokens[0];
  const simplified = tokens.map(simplifySlugToken).join(' ');
  const meaningful = tokens.filter((t) => t.length >= 4 && !ARTICLE_STOPWORDS.has(t));

  return Array.from(
    new Set([full, firstThree, firstTwo, simplified, ...meaningful.slice(0, 3), firstToken].map((q) => q.trim()).filter(Boolean))
  );
};

const fetchArticleFallbackCandidates = async (
  query: string,
  page: number,
  options?: { signal?: AbortSignal }
): Promise<Article[]> => {
  const params = new URLSearchParams({
    page: String(page),
    perPage: '50',
    where: JSON.stringify({ publish: 1, moderation: 1 }),
  });
  if (query) {
    params.set('query', query);
  }

  const res = await fetchArticlesWithSession(`${GET_ARTICLES}?${params.toString()}`, options?.signal, LONG_TIMEOUT);
  if (!res.ok) return [];

  const payload = await safeJsonParse<unknown>(res, []);
  return unwrapList<Article>(payload);
};

const findArticleBySlugFallback = async (
  slug: string,
  options?: { signal?: AbortSignal }
): Promise<Article | null> => {
  const queries = buildArticleFallbackQueries(slug);
  if (queries.length === 0) return null;

  let bestMatch: Article | null = null;
  let bestScore = 0;

  for (const query of queries) {
    const queryWordCount = query.split(/\s+/).filter(Boolean).length;
    const maxPages = queryWordCount <= 1 ? 4 : 2;

    for (let page = 1; page <= maxPages; page += 1) {
      const candidates = await fetchArticleFallbackCandidates(query, page, options);
      if (!candidates.length) break;

      for (const candidate of candidates) {
        const score = scoreArticleSlugSimilarity(slug, candidate);
        if (score < 0.72) continue;
        if (!bestMatch || score > bestScore) {
          bestMatch = candidate;
          bestScore = score;
        }
      }

      if (bestMatch && bestScore >= 1.1) {
        return bestMatch;
      }
    }
  }

  return bestMatch;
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

export const fetchArticle = async (
  id: number,
  options?: { signal?: AbortSignal; throwOnError?: boolean }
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
  options?: { signal?: AbortSignal; throwOnError?: boolean }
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
  let canonicalNotFound = false;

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
        if (article.id) await rememberFetchedArticle(article, normalizedSlug, options?.signal);
        return article;
      }

      const resolvedId = Number(resolved?.id);
      if (Number.isFinite(resolvedId) && resolvedId > 0) {
        return fetchArticle(resolvedId, options);
      }
    }

    if (resolverRes.status === 404) {
      const directRes = await fetchArticlesWithSession(
        `${GET_ARTICLES}by-slug/${safeSlug}/`,
        options?.signal,
        10000
      );

      if (directRes.ok) {
        const article = await safeJsonParse<Article>(directRes, {} as Article);
        if (article.id) await rememberFetchedArticle(article, normalizedSlug, options?.signal);
        return article;
      }

      const isMissing = directRes.status === 404 || directRes.status === 410;
      const notFoundError = Object.assign(new Error(isMissing
        ? i18nT('errorsStatic:api.articles.notFoundBySlug', { slug: normalizedSlug })
        : i18nT('errorsStatic:api.articles.loadOneFailed')), { status: directRes.status });
      canonicalNotFound = true;
      if (options?.throwOnError) {
        throw notFoundError;
      }
      return {} as Article;
    }

    throw new Error(`HTTP ${resolverRes.status}: ${resolverRes.statusText}`);
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
    if (canonicalNotFound) {
      if (options?.throwOnError) throw e;
      return {} as Article;
    }
    if (isRecoverablePublicStaleError(e)) {
      const cached = await readArticleOffline(normalizedSlug);
      if (cached) return cached;
    }
  }

  try {
    const fallbackArticle = await findArticleBySlugFallback(normalizedSlug, options);
    if (fallbackArticle && fallbackArticle.id) {
      await rememberFetchedArticle(fallbackArticle, normalizedSlug, options?.signal);
      return fallbackArticle;
    }
  } catch (e: unknown) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw e;
    }
  }

  const notFoundError = new Error(i18nT('errorsStatic:api.articles.notFoundBySlug', { slug: normalizedSlug }));
  if (options?.throwOnError) {
    throw notFoundError;
  }
  return {} as Article;
};
