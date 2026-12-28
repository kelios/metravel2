import type { ImmutableRequest } from 'expo-server'
import { stripToDescription } from '@/components/travel/utils/travelHelpers'
import { routeMetadata, shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

export { default } from '@/components/article/ArticleRouteFallback.web'

export async function loader(request: ImmutableRequest | undefined, params: Record<string, string | string[]>) {
  const { loadArticleRoute } = await import('@/components/article/articleRouteLoader')
  return loadArticleRoute(request, params)
}

export async function generateMetadata(request?: ImmutableRequest, params: Record<string, string | string[]> = {}) {
  // Expo extracts the route loader and metadata as independent server exports.
  // Import the shared resolver here too; the sibling loader symbol is absent
  // in the actual metadata bundle during the static SSR shell render.
  const { loadArticleRoute } = await import('@/components/article/articleRouteLoader')
  const payload = await loadArticleRoute(request, params)
  if (!payload) return shellRouteMetadata()
  const { article } = payload
  return routeMetadata({
    title: `${article.name} | MeTravel`,
    description: stripToDescription(article.description),
    canonical: `/article/${article.slug}`,
    image: article.article_image_thumb_url,
    ogType: 'article',
    robots: 'noindex, nofollow',
  })
}
