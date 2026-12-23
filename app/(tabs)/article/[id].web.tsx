import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ActivityIndicator,
  StyleSheet,
  ScrollView,
} from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Card } from '@/ui/paper'
import ArticleUnavailable from '@/components/article/ArticleUnavailable.web'
import { getErrorStatus } from '@/api/parsers/apiResponseParser'
import ArticleActivationCtaSection from '@/components/article/ArticleActivationCtaSection'
import ArticleNextStepSection from '@/components/article/ArticleNextStepSection'
import ArticlePublicAuthorBanner from '@/components/article/ArticlePublicAuthorBanner'
import { ArticleArchiveBadge, isArchivedGiveaway } from '@/components/article/ArticleArchiveBadge'
import { removeRetiredGiveawayEntry } from '@/components/article/archivedArticleBody'
import OfflineSaveControl from '@/components/offline/OfflineSaveControl'
import { extractArticleIdFromParam } from '@/api/articles'
import { articleQueryOptions } from '@/api/articleQueries'
import { SafeHtml } from '@/components/article/SafeHtml'
import { useFavorites } from '@/context/FavoritesContext'
import { useThemedColors } from '@/hooks/useTheme'
import { useContentScrollAnalytics } from '@/hooks/useContentScrollAnalytics'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { jsonLdScript } from '@/components/seo/jsonLdScript'
import { buildCanonicalUrl } from '@/utils/seo'
import { stripToDescription } from '@/components/travel/utils/travelHelpers'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import { webTouchScrollStyle } from '@/utils'
import { translate as i18nT } from '@/i18n'
import { saveArticleOffline } from '@/services/offline/articleOfflineAdapter'
import { shellRouteMetadata } from '@/utils/seoRoutes/routeMetadata'
import { buildLegacyArticleJsonLd, LEGACY_ARTICLE_JSON_LD_MARKER } from '@/utils/seoRoutes/legacyArticleJsonLd'


export default function ArticleDetails() {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { addToHistory } = useFavorites()

  const params = useLocalSearchParams()
  const routeParam = Array.isArray(params.id) ? String(params.id[0] ?? '') : String(params.id ?? '')
  const numericId = useMemo(() => extractArticleIdFromParam(routeParam), [routeParam])
  const normalizedSlug = useMemo(() => {
    const base = String(routeParam || '').trim().split('#')[0].split('?')[0]
    if (!/%[0-9A-Fa-f]{2}/.test(base)) return base
    try {
      return decodeURIComponent(base)
    } catch {
      return base
    }
  }, [routeParam])
  const routeKey = useMemo(() => {
    if (numericId) return String(numericId)
    return normalizedSlug
  }, [numericId, normalizedSlug])

  const articleQuery = useQuery(articleQueryOptions(normalizedSlug || null))
  const article = articleQuery.data ?? null
  const isLoading = Boolean(normalizedSlug) && articleQuery.isPending
  const errorMessage = articleQuery.error
    ? articleQuery.error.message || i18nT('sharedStatic:article.loadFailed')
    : null
  const articlePath = useMemo(() => {
    if (article?.slug) return `/article/${article.slug}`
    if (routeKey) return `/article/${routeKey}`
    if (article?.id) return `/article/${article.id}`
    return undefined
  }, [article?.id, article?.slug, routeKey])
  const handleContentScroll = useContentScrollAnalytics({
    source: 'article_detail',
    contentType: 'article',
    contentId: article?.id ?? routeKey,
  })

  useEffect(() => {
    if (!article || !articlePath) return

    void addToHistory({
      id: article.id ?? article.slug ?? articlePath,
      type: 'article',
      title: article.name,
      imageUrl: article.article_image_thumb_url || article.article_image_thumb_small_url,
      url: articlePath,
    })
  }, [addToHistory, article, articlePath])

  const seo = useMemo(() => {
    const hasResolvedArticle = Boolean(article?.id) && !errorMessage
    const title = hasResolvedArticle && article?.name
      ? `${article.name} | MeTravel`
      : i18nT('shared:app.tabs.article.id.statya_ne_naydena_metravel_82a6d640')
    const description = hasResolvedArticle
      ? stripToDescription(article?.description)
      : i18nT('shared:app.tabs.article.id.statya_ne_naydena_proverte_ssylku_ili_vernit_4adc2c7f')
    const canonicalKey = article?.id || routeKey
    const canonical = hasResolvedArticle && canonicalKey
      ? buildCanonicalUrl(`/article/${canonicalKey}`)
      : buildCanonicalUrl('/articles')
    const image = hasResolvedArticle ? article?.article_image_thumb_url || undefined : undefined
    const jsonLd = article ? buildLegacyArticleJsonLd({
      headline: article.name,
      description,
      canonical,
      image,
    }) : null
    const robots = hasResolvedArticle ? undefined : 'noindex, nofollow'
    return { title, description, canonical, image, jsonLd, robots }
  }, [article, errorMessage, routeKey])

  // ⚠️ CRITICAL: InstantSEO must render from the FIRST render, not after async data loads.
  // react-helmet-async has a race condition on direct page loads: if a Helmet instance
  // mounts late (after requestAnimationFrame), meta tags are committed as empty.
  const seoBlock = (
    <InstantSEO
      headKey={`article-${routeKey || 'unknown'}`}
      title={seo.title}
      description={seo.description}
      canonical={seo.canonical}
      image={seo.image}
      ogType="article"
      robots={seo.robots}
      additionalTags={seo.jsonLd ? jsonLdScript(seo.jsonLd, { marker: LEGACY_ARTICLE_JSON_LD_MARKER }) : undefined}
    />
  )

  if (isLoading) {
    return <>{seoBlock}<ActivityIndicator /></>
  }

  if (!article || errorMessage) {
    return (
      <>
        {seoBlock}
        <SafeAreaView style={{ flex: 1 }} testID="article-detail-screen">
          <ScrollView style={[styles.container, webTouchScrollStyle]} contentContainerStyle={styles.centerContent}>
            <ArticleUnavailable
              notFound={!normalizedSlug || [404, 410].includes(getErrorStatus(articleQuery.error) ?? 0)}
              retrying={articleQuery.isFetching}
              retry={() => { void articleQuery.refetch() }}
            />
          </ScrollView>
        </SafeAreaView>
      </>
    )
  }

  // #709: canonical rich_text.description.safe_html с бэка, description — fallback
  const articleContent = resolveServerRichTextHtml(article.rich_text?.description, article.description)
  const isClosed = isArchivedGiveaway(article)
  // The legacy API does not carry a content locale. Only this verified Russian
  // archive is annotated; the page shell and its interactive controls keep their locale.
  const contentLanguage = isClosed ? 'ru' : undefined
  const richBody = (
    <SafeHtml
      html={isClosed ? removeRetiredGiveawayEntry(articleContent.html) : articleContent.html}
      serverSanitized={articleContent.serverSanitized}
      imageAlt={article.name}
      style={{ marginTop: 16 }}
    />
  )

  return (
    <>
      {seoBlock}
      <SafeAreaView style={{ flex: 1 }} testID="article-detail-screen">
        <ScrollView
          style={[styles.container, webTouchScrollStyle]}
          contentContainerStyle={styles.contentContainer}
          onScroll={handleContentScroll}
          scrollEventThrottle={64}
        >
          <Stack.Screen options={{ headerTitle: article.name }} />
          {articleContent.html && (
            <Card style={styles.card}>
              <Card.Content>
                <h1 lang={contentLanguage} style={{ fontSize: 18, fontWeight: '700', margin: 0 } as any}>{article.name}</h1>
                {isClosed && <ArticleArchiveBadge />}
                <ArticlePublicAuthorBanner article={article} />
                <ArticleNextStepSection articleId={article.id ?? article.slug} />
                <OfflineSaveControl
                  type="article"
                  sourceId={article.id ?? article.slug ?? routeKey}
                  onSave={(includePhotos) => saveArticleOffline(article, { pinned: true, includePhotos, routeParam: routeKey })}
                />
                {contentLanguage ? <div lang={contentLanguage}>{richBody}</div> : richBody}
                <ArticleActivationCtaSection article={article} redirectPath={articlePath} />
              </Card.Content>
            </Card>
          )}
        </ScrollView>
      </SafeAreaView>
    </>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    contentContainer: {
      flexGrow: 1,
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 24,
    },
    centerContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
      gap: 12,
    },
    card: {
      width: '100%',
      elevation: 5,
      backgroundColor: colors.surface,
      borderRadius: 10,
      maxWidth: 960,
      borderWidth: 1,
      borderColor: colors.border,
    },
  })

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана
export function generateMetadata() {
  return shellRouteMetadata()
}
