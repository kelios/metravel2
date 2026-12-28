import { useMemo } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  ScrollView,
} from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import ArticleRatingSection from '@/components/article/ArticleRatingSection'
import ArticleActivationCtaSection from '@/components/article/ArticleActivationCtaSection'
import ArticleNextStepSection from '@/components/article/ArticleNextStepSection'
import ArticleAuthorBanner from '@/components/article/ArticleAuthorBanner'
import OfflineSaveControl from '@/components/offline/OfflineSaveControl'
import { Card, Title } from '@/ui/paper'
import { SafeHtml } from '@/components/article/SafeHtml'
import { useArticleRouteModel } from '@/hooks/useArticleRouteModel'
import { useThemedColors } from '@/hooks/useTheme'
import { useContentScrollAnalytics } from '@/hooks/useContentScrollAnalytics'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import { translate as i18nT } from '@/i18n'
import { saveArticleOffline } from '@/services/offline/articleOfflineAdapter'


/**
 * #1181: fallback-роут статьи.
 *
 * Реальные экраны лежат в `[id].web.tsx` и `[id].native.tsx` — их и резолвит Metro для
 * web и native. Этот файл ни на одной платформе не рендерится, но обязан существовать:
 * без него expo-router валит сборку («does not have a fallback sibling file without a
 * platform extension»).
 *
 * Раньше он статически тянул RNRH и его iframe-плагин, а так как `require.context`
 * роутера кладёт в граф ВСЕ файлы `app/`, включая неразрешаемые платформой, весь куст
 * библиотеки оказывался в web-`__common` (~496 КБ на каждой странице). Поэтому здесь
 * только `SafeHtml`: он работает на обеих платформах и вендоров не тянет.
 */
export default function ArticleDetails() {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const params = useLocalSearchParams()
  const { article, articlePath, isLoading, errorMessage, normalizedSlug } = useArticleRouteModel(params.id)
  const handleContentScroll = useContentScrollAnalytics({
    source: 'article_detail',
    contentType: 'article',
    contentId: article?.id ?? normalizedSlug,
  })

  if (isLoading) {
    return <ActivityIndicator />
  }

  if (!article || errorMessage) {
    return (
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView style={styles.container} contentContainerStyle={styles.centerContent}>
          <Title style={styles.errorTitle}>{i18nT('shared:app.tabs.article.id.statya_ne_naydena_697a610d')}</Title>
          <SafeHtml html={errorMessage || i18nT('sharedStatic:article.checkLink')} />
        </ScrollView>
      </SafeAreaView>
    )
  }

  // #709: canonical rich_text.description.safe_html с бэка, description — fallback
  const articleContent = resolveServerRichTextHtml(article.rich_text?.description, article.description)

  return (
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.contentContainer}
            onScroll={handleContentScroll}
            scrollEventThrottle={64}
        >
          <Stack.Screen options={{ headerTitle: article.name }} />
          {articleContent.html && (
              <Card style={styles.card}>
                <Card.Content>
                  {/* Заголовок даёт навигационный header (headerTitle) — в теле не дублируем (F-4). */}
                  <ArticleAuthorBanner article={article} />
                  <ArticleNextStepSection articleId={article.id ?? article.slug} />
                  <OfflineSaveControl
                    type="article"
                    sourceId={article.id ?? article.slug ?? normalizedSlug}
                    onSave={(includePhotos) => saveArticleOffline(article, { pinned: true, includePhotos, routeParam: normalizedSlug })}
                  />
                  <SafeHtml
                    html={articleContent.html}
                    serverSanitized={articleContent.serverSanitized}
                    imageAlt={article.name}
                    style={{ marginTop: 16 }}
                  />
                  <ArticleRatingSection
                      articleId={article.id as number}
                      initialRating={article.rating}
                      initialCount={article.rating_count}
                      initialUserRating={article.user_rating}
                  />
                  <ArticleActivationCtaSection article={article} redirectPath={articlePath} />
                </Card.Content>
              </Card>
          )}
        </ScrollView>
      </SafeAreaView>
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
      justifyContent: 'center',
    },
    centerContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    errorTitle: {
      textAlign: 'center',
      marginBottom: 12,
    },
    card: {
      margin: 20,
      elevation: 5,
      backgroundColor: colors.surface,
      borderRadius: 10,
      maxWidth: 800,
      borderWidth: 1,
      borderColor: colors.border,
    },
  })
