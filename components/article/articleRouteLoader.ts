import type { ImmutableRequest } from 'expo-server'
import type { Article } from '@/types/types'
import { memoizePublicRouteData } from '@/utils/ssr/publicRouteData'
import { fetchPublicRouteJsonResponse, publicRouteError } from '@/utils/ssr/fetchPublicRouteJson'
import { guardServerSafeHtml } from '@/utils/serverSafeHtml'
import { sanitizeRichText } from '@/utils/sanitizeRichText'

export type ArticleLoaderPayload = { article: Article; routeKey: string } | null

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null

export async function loadArticleRoute(request: ImmutableRequest | undefined, params: Record<string, string | string[]>): Promise<ArticleLoaderPayload> {
  if (!request || process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR !== 'true') return null
  const key = params.id
  if (typeof key !== 'string' || !/^[A-Za-z0-9-]{1,2048}$/.test(key)) throw publicRouteError(404)
  return memoizePublicRouteData(request, `legacy-article:${key}`, async () => {
    const readiness = await fetchPublicRouteJsonResponse(request, `articles/document-readiness/${key}/`, 'error', 'content-location')
    if (readiness.status === 404) throw publicRouteError(404)
    if (readiness.status !== 204) throw publicRouteError(503)
    const match = /^\/article\/([a-z0-9-]+-([1-9]\d*))$/.exec(readiness.contentLocation ?? '')
    const id = Number(match?.[2])
    if (!match || match[1].length > 2048 || !Number.isSafeInteger(id) || id <= 0) throw publicRouteError(503)
    const response = await fetchPublicRouteJsonResponse(request, `articles/${id}/`)
    const raw = record(response.data)
    if (response.status !== 200 || !raw || raw.id !== id || raw.slug !== match[1]
        || raw.canonical_url !== readiness.contentLocation || raw.publish !== true
        || typeof raw.name !== 'string' || !raw.name.trim() || typeof raw.description !== 'string') throw publicRouteError(503)
    const rich = record(record(raw.rich_text)?.description)
    const safeHtml = typeof rich?.safe_html === 'string' && rich.safe_html.trim()
      ? guardServerSafeHtml(rich.safe_html) : sanitizeRichText(raw.description)
    if (!safeHtml.trim()) throw publicRouteError(503)
    const type = record(raw.article_type)
    // Only the fields used by the public screen; never serialize a whole API response into HTML.
    const article = {
      id, slug: match[1], name: raw.name, description: safeHtml,
      rich_text: { description: { safe_html: safeHtml, plain_text: '' } },
      article_type: type && typeof type.id === 'number' && typeof type.name === 'string' && typeof type.status === 'number'
        ? { id: type.id, name: type.name, status: type.status } : undefined,
      author_id: typeof raw.author_id === 'number' && Number.isSafeInteger(raw.author_id) && raw.author_id > 0 ? raw.author_id : undefined,
      created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
      article_image_thumb_url: typeof raw.article_image_thumb_url === 'string' ? raw.article_image_thumb_url : undefined,
      article_image_thumb_small_url: typeof raw.article_image_thumb_small_url === 'string' ? raw.article_image_thumb_small_url : undefined,
    } as Article
    return { article, routeKey: key }
  })
}
