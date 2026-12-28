import { useEffect } from 'react'
import { useFavorites } from '@/context/FavoritesContext'
import { translate as i18nT } from '@/i18n'
import { getErrorStatus } from '@/api/parsers/apiResponseParser'
import { isAuthoredByBlocked } from '@/api/blockSensitiveQueries'
import { useArticleQuery } from '@/hooks/useArticleQuery'
import { useAuthStore } from '@/stores/authStore'
import { extractArticleIdFromParam, normalizeArticleRouteParam } from '@/utils/articleRouteParam'
import type { ArticleLoaderPayload } from '@/components/article/articleRouteLoader'

export function articleRouteIdentity(id: string | string[] | undefined) {
  const raw = Array.isArray(id) ? id[0] : id
  const normalizedSlug = normalizeArticleRouteParam(raw ?? '')
  const numericId = extractArticleIdFromParam(raw)
  return { normalizedSlug, routeKey: numericId ? String(numericId) : normalizedSlug }
}

export function useArticleRouteModel(id: string | string[] | undefined, loaded: ArticleLoaderPayload = null) {
  const { addToHistory } = useFavorites()
  const { normalizedSlug, routeKey } = articleRouteIdentity(id)
  const initial = loaded?.routeKey === normalizedSlug ? loaded.article : null
  const queryParam = initial?.id && initial.slug !== normalizedSlug ? String(initial.id) : normalizedSlug || null
  const { query: articleQuery, visible, viewer } = useArticleQuery(queryParam)
  // Never seed the session-aware cache or history with the guest SSR payload.
  const showInitial = initial && articleQuery.isPending && (!viewer ||
    (!viewer.offlineOnly && viewer.isCurrent() && !useAuthStore.getState().isAuthenticated && !isAuthoredByBlocked(initial)))
  const article = visible ?? (showInitial ? initial : null)
  const isLoading = Boolean(normalizedSlug) && articleQuery.isPending && !article
  const errorMessage = !normalizedSlug ? i18nT('shared:app.tabs.article.id.statya_ne_naydena_697a610d')
    : articleQuery.error ? articleQuery.error.message || i18nT('sharedStatic:article.loadFailed') : null
  const notFound = !normalizedSlug || [404, 410].includes(getErrorStatus(articleQuery.error) ?? 0)
  const pathKey = article?.slug || routeKey || article?.id
  const articlePath = pathKey ? `/article/${pathKey}` : undefined

  useEffect(() => {
    if (!visible || !articlePath || !viewer?.isCurrent() || viewer.offlineOnly || isAuthoredByBlocked(visible)) return
    void addToHistory({
      id: visible.id ?? visible.slug ?? articlePath,
      type: 'article',
      title: visible.name,
      imageUrl: visible.article_image_thumb_url || visible.article_image_thumb_small_url,
      url: articlePath,
    })
  }, [addToHistory, visible, articlePath, viewer])

  return { article, articlePath, normalizedSlug, routeKey, isLoading, errorMessage, notFound, articleQuery, initial }
}
