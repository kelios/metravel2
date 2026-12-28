import { extractArticleIdFromParam } from '@/utils/articleRouteParam';
import { queryKeys } from '@/api/queryKeys';
import { translate as i18nT } from '@/i18n';
import type { Article } from '@/types/types';

/** The detail and its breadcrumb share both the cache identity and failure policy. */
export const articleQueryOptions = (param: string | null, viewer?: { key: string; offlineOnly: boolean; isCurrent: () => boolean } | null) => {
  const id = extractArticleIdFromParam(param);
  const baseKey = queryKeys.article(id !== null && param === String(id) ? id : param ?? undefined);
  return {
    // A slug ending in a number may resolve to a different article through
    // the legacy fallback; it must not poison that numeric route's cache.
    queryKey: viewer ? [...baseKey, viewer.key] as const : baseKey,
    enabled: Boolean(param) && viewer !== null,
    staleTime: 600_000,
    gcTime: 600_000,
    retry: false as const,
    // The transport owns offline fallback; allow it to read the saved article.
    networkMode: 'always' as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      if (!param) return null;
      // Breadcrumbs run on every route; load article transport only for a detail.
      const assertCurrent = () => {
        if (signal.aborted || (viewer && !viewer.isCurrent())) {
          throw Object.assign(new Error(i18nT('sharedStatic:article.loadFailed')), { name: 'AbortError' });
        }
      };
      assertCurrent();
      // Failed session verification permits the public snapshot only. Never
      // dispatch a detail request, even if connectivity returns mid-read.
      if (viewer?.offlineOnly) {
        const { readArticleOffline } = await import('@/services/offline/articleOfflineAdapter');
        assertCurrent();
        let saved = await readArticleOffline(id ?? param);
        assertCurrent();
        if (!saved && id && param !== String(id)) {
          saved = await readArticleOffline(param);
          assertCurrent();
        }
        if (!saved?.id) throw new Error(i18nT('sharedStatic:article.loadFailed'));
        return saved;
      }
      const { fetchArticle, fetchArticleBySlug } = await import('@/api/articles');
      assertCurrent();
      const options = { signal, throwOnError: true, assertCurrent };
      let article: Article;
      if (!id) {
        article = await fetchArticleBySlug(param, options);
      } else {
        try {
          article = await fetchArticle(id, options);
        } catch (error) {
          assertCurrent();
          if (param === String(id) || (error instanceof Error && error.name === 'AbortError')) throw error;
          article = await fetchArticleBySlug(param, options);
        }
      }
      assertCurrent();
      if (!article?.id) throw new Error(i18nT('shared:app.tabs.article.id.statya_ne_naydena_697a610d'));
      return article;
    },
  };
};
