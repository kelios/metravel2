import type { Article } from '@/types/types';
import { normalizeArticleRouteParam as normalizeParamValue } from '@/utils/articleRouteParam';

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
  if (article.slug) return typeof article.slug === 'string' ? normalizeParamValue(article.slug) : '';
  return typeof article.url === 'string' ? extractSlugFromArticleUrl(article.url) : '';
};

export const scoreArticleSlugSimilarity = (requestedSlug: string, article: Article): number => {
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

export const ARTICLE_PAGE_SIZE = 50;
const MAX_REQUESTS = 8;
const TIME_LIMIT_MS = 10_000;

type CandidatePage = { items: Article[]; total: number | null; next?: unknown };
export type ArticleCandidateSearch = (
  query: string, page: number, signal: AbortSignal, remainingMs: number,
) => Promise<CandidatePage>;

const cancelled = () => Object.assign(new Error('Article lookup cancelled'), { name: 'AbortError' });

/** A later page or alternate spelling may tie even a very strong first hit.
 * Never redirect on a partial, malformed or ambiguous result set. */
export async function findArticleBySlugFallback(
  slug: string, search: ArticleCandidateSearch, signal?: AbortSignal,
): Promise<Article | null> {
  if (signal?.aborted) throw cancelled();
  if (!/^[a-z0-9_-]{1,2048}$/i.test(slug)) return null;
  const queries = buildArticleFallbackQueries(slug);
  if (!queries.length) return null;

  const controller = new AbortController();
  const deadline = Date.now() + TIME_LIMIT_MS;
  const stop = () => controller.abort();
  const timer = setTimeout(stop, TIME_LIMIT_MS);
  signal?.addEventListener('abort', stop, { once: true });
  // Body readers may not observe abort after headers. Bound the caller too.
  const stopped = new Promise<null>((resolve) => {
    controller.signal.addEventListener('abort', () => resolve(null), { once: true });
  });

  let best: Article | null = null;
  let bestScore = 0;
  let tied = false;
  let requests = 0;
  try {
    for (const query of queries) {
      const maxPages = query.includes(' ') ? 2 : 4;
      // Overlapping pages can hide a tie. The same article in another spelling is expected.
      const seen = new Set<number>();
      let expected: number | null = null;
      for (let page = 1; ; page++) {
        const remaining = deadline - Date.now();
        if (signal?.aborted) throw cancelled();
        if (remaining <= 0 || requests >= MAX_REQUESTS || page > maxPages) return null;
        requests++;
        const result = await Promise.race([stopped, search(query, page, controller.signal, remaining)]);
        if (signal?.aborted) throw cancelled();
        if (!result || controller.signal.aborted || Date.now() >= deadline) return null;
        const { items, total, next } = result;
        const offset = (page - 1) * ARTICLE_PAGE_SIZE;
        if (page > 1 && total !== expected) return null;
        expected = total;
        if (items.length > ARTICLE_PAGE_SIZE ||
            (total !== null && items.length !== Math.min(ARTICLE_PAGE_SIZE, total - offset))) return null;

        for (const item of items) {
          const id = item?.id;
          if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || seen.has(id) ||
              typeof item.name !== 'string' || !item.name.trim() || !/^[a-z0-9_-]{1,2048}$/i.test(extractArticleSlugCandidate(item))) return null;
          seen.add(id);
          const score = scoreArticleSlugSimilarity(slug, item);
          if (score < 0.72) continue;
          if (score > bestScore) {
            best = item;
            bestScore = score;
            tied = false;
          } else if (score === bestScore && item.id !== best?.id) {
            tied = true;
          }
        }
        if (next && (items.length < ARTICLE_PAGE_SIZE || total === offset + items.length)) return null;
        if (total === offset + items.length || items.length < ARTICLE_PAGE_SIZE) break;
      }
    }
    return tied || Date.now() >= deadline ? null : best;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
