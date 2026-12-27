import {ActivityIndicator, StyleSheet, Text, View, Platform, ScrollView, RefreshControl} from 'react-native'
import ArticleListItem from '@/components/article/ArticleListItem'
import {Fragment, useEffect, useMemo, useState, useSyncExternalStore} from 'react'
import {Articles} from '@/types/types'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import {fetchArticles} from '@/api/articleCatalog'
import PaginationComponent from '@/components/ui/PaginationComponent'
import {Link, useLocalSearchParams, useRouter, type Href} from 'expo-router'
import ErrorDisplay from '@/components/ui/ErrorDisplay'
import EmptyState from '@/components/ui/EmptyState'
import ContributionBanner from '@/components/common/ContributionBanner'
import EmailSubscriptionForm from '@/components/common/EmailSubscriptionForm'
import { useThemedColors } from '@/hooks/useTheme'
import { asBottomDimension, useViewportScreenBottomInset } from '@/components/layout/bottomChromeInset'
import { FlashList } from '@shopify/flash-list'
import { keepPreviousData, onlineManager, useQuery } from '@tanstack/react-query'
import { queryConfigs } from '@/utils/reactQueryConfig'
import { queryKeys } from '@/api/queryKeys'
import { useIsFocused } from 'expo-router'
import { webTouchScrollStyle } from '@/utils'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { buildCanonicalUrl, buildOgImageUrl, DEFAULT_OG_IMAGE_PATH } from '@/utils/seo'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler'
import { buildArticlesHrefFromSource, normalizeArticleListSourceHref } from '@/utils/articleNavigation'
import { translate as i18nT } from '@/i18n'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { buildNewsCatalogRows, isCompleteNewsCatalog, type NewsCatalogRow } from '@/components/article/newsCatalogRows'
import { staticRouteMetadata } from '@/utils/seoRoutes/routeMetadata'

// The online manager is a store, not a reactive getter. On web an explicit
// browser offline event is decisive even if reachability is still updating.
const subscribeNewsOnline = (callback: () => void) => {
  const unsubscribe = onlineManager.subscribe(callback)
  if (Platform.OS !== 'web' || typeof window === 'undefined') return unsubscribe
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { unsubscribe(); window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
const getNewsOnline = () => onlineManager.isOnline()
  && (Platform.OS !== 'web' || typeof navigator === 'undefined' || navigator.onLine !== false)
const getServerNewsOnline = () => true

const getArticlesPageTitleStyle = (colors: ReturnType<typeof useThemedColors>) => ({
  fontSize: `${DESIGN_TOKENS.typography.scale.h1.fontSize}px`,
  lineHeight: `${DESIGN_TOKENS.typography.scale.h1.lineHeight}px`,
  letterSpacing: `${DESIGN_TOKENS.typography.scale.h1.letterSpacing}px`,
  fontWeight: DESIGN_TOKENS.typography.scale.h1.fontWeight,
  flexGrow: 0,
  flexShrink: 0,
  flexBasis: 'auto' as const,
  width: '100%',
  margin: 0,
  paddingTop: DESIGN_TOKENS.spacing.sm,
  paddingRight: DESIGN_TOKENS.spacing.md,
  paddingBottom: DESIGN_TOKENS.spacing.sm,
  paddingLeft: DESIGN_TOKENS.spacing.md,
  boxSizing: 'border-box' as const,
  color: colors.text,
  backgroundColor: colors.surface,
  textAlign: 'center' as const,
})


export default function TabOneScreen() {
  const initialPage = 0
  const isFocused = useIsFocused()
  const router = useRouter()
  const online = useSyncExternalStore(subscribeNewsOnline, getNewsOnline, getServerNewsOnline)
  const colors = useThemedColors()
  const { bottom: viewportBottomInset } = useViewportScreenBottomInset()
  const styles = useMemo(() => getStyles(colors), [colors])
  const pageTitleStyle = useMemo(() => getArticlesPageTitleStyle(colors), [colors])
  const pageTitle = i18nT('seoStatic:root.articles.title')
  const pageHeading = pageTitle.replace(/\s*\|\s*MeTravel\s*$/i, '')

  const webPageHeading = Platform.OS === 'web' ? (
    <>
      <h1 style={pageTitleStyle}>{pageHeading}</h1>
      <Link href="/search" style={styles.guideLink}>
        {i18nT('sharedStatic:newsCatalog.guidesLink')}
      </Link>
    </>
  ) : null

  const itemsPerPageOptions = [10, 20, 30, 50, 100]
  const minimumPageSize = Math.min(...itemsPerPageOptions)
  const [currentPage, setCurrentPage] = useState(initialPage)
  const [itemsPerPage, setItemsPerPage] = useState(itemsPerPageOptions[2])

  // 👇 безопасно получаем user_id
  const params = useLocalSearchParams()
  const user_id = typeof params.user_id === 'string' ? params.user_id : undefined
  const sourceHref = useMemo(() => normalizeArticleListSourceHref(params.from), [params.from])
  const articleListReturnHref = useMemo(() => buildArticlesHrefFromSource(sourceHref), [sourceHref])

  useAndroidBackHandler(undefined, {
    resolveBack: sourceHref
      ? () => {
          router.dismissTo(sourceHref as Href)
          return true
        }
      : undefined,
  })

  useEffect(() => {
    setCurrentPage(0)
  }, [itemsPerPage, user_id])

  const handlePageChange = (newPage: number) => {
    setCurrentPage(newPage)
  }

  const {
    data: articles,
    isLoading,
    isFetching,
    isError,
    isSuccess,
    isFetchedAfterMount,
    isPlaceholderData,
    fetchStatus,
    error,
    refetch,
  } = useQuery<Articles>({
    queryKey: queryKeys.articles({ page: currentPage, itemsPerPage, user_id }),
    queryFn: ({ signal }) =>
      fetchArticles(currentPage, itemsPerPage, { user_id }, { signal, throwOnError: true }) as any,
    placeholderData: keepPreviousData,
    ...queryConfigs.paginated,
    // A cached archive alone cannot prove that nothing has been published since.
    refetchOnMount: 'always',
    refetchOnReconnect: 'always',
  })

  // ✅ ИСПРАВЛЕНИЕ: Обработка состояний загрузки и ошибок
  if (isLoading && !articles) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <View style={styles.container}>
          <View style={styles.content}>
            {webPageHeading}
            <View style={{ padding: 16 }}>
              {Platform.OS !== 'web' && (
                <SkeletonLoader width={200} height={32} borderRadius={4} style={{ marginBottom: 24 }} />
              )}
              {Array.from({ length: 5 }).map((_, index) => (
                <View key={index} style={{ marginBottom: 16 }}>
                  <SkeletonLoader width="100%" height={120} borderRadius={12} />
                </View>
              ))}
            </View>
          </View>
        </View>
      </SafeAreaView>
    )
  }

  if (isError && !articles) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <View style={styles.container}>
          <View style={styles.content}>
            {webPageHeading}
            <ErrorDisplay
              message={error instanceof Error ? error.message : i18nT('shared:app.tabs.articles.ne_udalos_zagruzit_stati_0e12241c')}
              onRetry={() => refetch()}
              variant="error"
            />
          </View>
        </View>
      </SafeAreaView>
    )
  }

  if (!articles || !articles.data || articles.data.length === 0) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <View style={styles.container}>
          <View style={styles.content}>
            {webPageHeading}
            <EmptyState
              density="full"
              icon="file-text"
              title={i18nT('shared:app.tabs.articles.statey_poka_net_11eef9a2')}
              description={user_id ? i18nT('shared:app.tabs.articles.u_etogo_polzovatelya_poka_net_opublikovannyh_09fa84d1') : i18nT('shared:app.tabs.articles.poka_net_opublikovannyh_statey_76359aa9')}
              variant="empty"
            />
          </View>
        </View>
      </SafeAreaView>
    )
  }

  const complete = isCompleteNewsCatalog(articles, {
    currentPage, filtered: Boolean(user_id), success: isSuccess && !isError, fetchedAfterMount: isFetchedAfterMount, placeholder: isPlaceholderData,
    fetching: isFetching, paused: fetchStatus === 'paused', online,
  })
  const rows = buildNewsCatalogRows(articles, complete)
  const renderRow = (row: NewsCatalogRow) => {
    if (row.kind === 'heading') return (
      <Text accessibilityRole="header" aria-level={2} style={styles.sectionHeading} testID={`news-section-${row.section}`}>
        {i18nT(row.section === 'archive' ? 'sharedStatic:newsCatalog.archive' : 'sharedStatic:newsCatalog.announcements')}
      </Text>
    )
    if (row.kind === 'status') return (
      <Text accessibilityLiveRegion="polite" style={styles.resultCount} testID="news-announcements-status">
        {i18nT(row.complete ? 'sharedStatic:newsCatalog.noCurrent' : 'sharedStatic:newsCatalog.noOtherLoaded')}
      </Text>
    )
    return <ArticleListItem article={row.article} returnHref={articleListReturnHref} />
  }

  return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        {isFocused && (
          <InstantSEO
            headKey="articles"
            title={pageTitle}
            description={i18nT('seoStatic:root.articles.description')}
            canonical={buildCanonicalUrl('/articles')}
            image={buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
            ogType="website"
            robots="noindex, nofollow"
          />
        )}
        <View
          testID="article-catalogue-content"
          style={[
            styles.container,
            // SafeAreaView adds numeric system insets, invalidating a CSS calc
            // string. Keep the viewport dock reserve on the ordinary web View.
            Platform.OS === 'web' && { paddingBottom: asBottomDimension(viewportBottomInset) },
          ]}
        >
          <View style={styles.content}>
            {webPageHeading}
            {articles.total === 1 && (
              <Text style={styles.resultCount}>{i18nT('sharedStatic:newsCatalog.singleResult')}</Text>
            )}
            {isError && (
              <ErrorDisplay
                message={error instanceof Error ? error.message : i18nT('shared:app.tabs.articles.ne_udalos_zagruzit_stati_0e12241c')}
                onRetry={() => refetch()}
                variant="warning"
              />
            )}
            {isFetching && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="small" color={colors.primaryDark} />
              </View>
            )}
            {Platform.OS === 'web' ? (
              <ScrollView
                style={[{ flex: 1, alignSelf: 'stretch' }, webTouchScrollStyle]}
                refreshControl={
                  <RefreshControl refreshing={isFetching} onRefresh={(() => refetch()) as () => void} />
                }
              >
                {rows.map(row => <Fragment key={row.key}>{renderRow(row)}</Fragment>)}
                <EmailSubscriptionForm source="article" pageUrl={buildCanonicalUrl('/articles')} clientOnly />
                <ContributionBanner variant="articles" />
              </ScrollView>
            ) : (
              <FlashList
                data={rows}
                renderItem={({ item }: { item: NewsCatalogRow }) => renderRow(item)}
                keyExtractor={(item: NewsCatalogRow) => item.key}
                getItemType={(item: NewsCatalogRow) => item.kind}
                {...({ estimatedItemSize: 120 } as any)}
                ListFooterComponent={
                  <>
                    <EmailSubscriptionForm source="article" pageUrl={buildCanonicalUrl('/articles')} clientOnly />
                    <ContributionBanner variant="articles" />
                  </>
                }
                refreshing={isFetching}
                onRefresh={() => refetch()}
                drawDistance={600}
                style={{ flex: 1, alignSelf: 'stretch' }}
              />
            )}
            {/* Keep page-size selection when a smaller size could create another page. */}
            {articles.total > minimumPageSize && (
              <PaginationComponent
                currentPage={currentPage}
                itemsPerPage={itemsPerPage}
                itemsPerPageOptions={itemsPerPageOptions}
                onPageChange={handlePageChange}
                onItemsPerPageChange={setItemsPerPage}
                totalItems={articles.total}
              />
            )}
          </View>
        </View>
      </SafeAreaView>
  )
}

const getStyles = (colors: ReturnType<typeof useThemedColors>) => {
  return StyleSheet.create({
    resultCount: { color: colors.text, padding: DESIGN_TOKENS.spacing.sm },
    sectionHeading: { color: colors.text, padding: DESIGN_TOKENS.spacing.sm, fontSize: DESIGN_TOKENS.typography.scale.h2.fontSize, fontWeight: '700' },
    guideLink: {
      alignSelf: 'center',
      color: colors.primaryText,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingVertical: DESIGN_TOKENS.spacing.sm,
      textDecorationLine: 'underline',
      fontWeight: '600',
    },
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    container: {
      flex: 1,
      flexDirection: 'row',
      width: '100%',
      backgroundColor: colors.background,
    },
    content: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      width: '100%',
      backgroundColor: colors.surface,
    },
    centerContent: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingOverlay: {
      padding: 16,
      alignItems: 'center',
      backgroundColor: colors.surface,
    },
  })
}

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); значения — общая таблица
// utils/seoRoutes/staticRoutes.js, та же, что у SSG-генератора.
export function generateMetadata() {
  return staticRouteMetadata('/articles')
}
