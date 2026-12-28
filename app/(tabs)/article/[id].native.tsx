import { useCallback, useMemo } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { goBackOrReplace } from '@/utils/backNavigation'
import { SafeAreaView } from 'react-native-safe-area-context'
import ArticleActivationCtaSection from '@/components/article/ArticleActivationCtaSection'
import ArticleNextStepSection from '@/components/article/ArticleNextStepSection'
import ArticleAuthorBanner from '@/components/article/ArticleAuthorBanner'
import OfflineSaveControl from '@/components/offline/OfflineSaveControl'
import StableContent from '@/components/travel/StableContent'
import { Card, Title } from '@/ui/paper'
import { SafeHtml } from '@/components/article/SafeHtml'
import { useArticleRouteModel } from '@/hooks/useArticleRouteModel'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useContentScrollAnalytics } from '@/hooks/useContentScrollAnalytics'
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler'
import { normalizeArticleReturnHref } from '@/utils/articleNavigation'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'
import { translate as i18nT } from '@/i18n'
import { saveArticleOffline } from '@/services/offline/articleOfflineAdapter'


export default function ArticleDetails() {
  const { width } = useResponsive()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const router = useRouter()
  const params = useLocalSearchParams()
  const returnHref = useMemo(() => normalizeArticleReturnHref(params.from), [params.from])
  const { article, articlePath, isLoading, errorMessage, normalizedSlug } = useArticleRouteModel(params.id)
  const handleContentScroll = useContentScrollAnalytics({
    source: 'article_detail',
    contentType: 'article',
    contentId: article?.id ?? normalizedSlug,
  })

  const handleBack = useCallback(() => {
    goBackOrReplace(router, returnHref ?? '/articles')
  }, [returnHref, router])

  // Аппаратная кнопка перехватывается только при явном returnHref; без него
  // работает штатное поведение навигатора.
  const handleAndroidBack = useCallback(() => {
    if (!returnHref) return false
    goBackOrReplace(router, returnHref)
    return true
  }, [returnHref, router])

  useAndroidBackHandler(handleAndroidBack)

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ headerTitle: i18nT('shared:app.tabs.article.id.statya_319c91fe'), headerBackVisible: false }} />
        <ArticleBackButton colors={colors} onPress={handleBack} styles={styles} />
        <ActivityIndicator style={styles.loader} color={colors.primaryDark} />
      </SafeAreaView>
    )
  }

  if (!article || errorMessage) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
        <Stack.Screen options={{ headerTitle: i18nT('shared:app.tabs.article.id.statya_ne_naydena_697a610d'), headerBackVisible: false }} />
        <ArticleBackButton colors={colors} onPress={handleBack} styles={styles} />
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
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      {/* Нативный header скрыт: заголовок и «Назад» дают собственный бар (правильная
          логика возврата, #573/#616) + один in-body <Title>. Иначе тройной заголовок. */}
      <Stack.Screen options={{ headerShown: false }} />
      <ArticleBackButton colors={colors} onPress={handleBack} styles={styles} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        onScroll={handleContentScroll}
        scrollEventThrottle={48}
      >
        {articleContent.html && (
          <Card style={styles.card}>
            <Card.Content>
              <Title>{article.name}</Title>
              <ArticleAuthorBanner article={article} />
              <ArticleNextStepSection articleId={article.id ?? article.slug} />
              <OfflineSaveControl
                type="article"
                sourceId={article.id ?? article.slug ?? normalizedSlug}
                onSave={(includePhotos) => saveArticleOffline(article, { pinned: true, includePhotos, routeParam: normalizedSlug })}
              />
              <View style={styles.richTextWrap}>
                <StableContent
                  html={articleContent.html}
                  serverSanitized={articleContent.serverSanitized}
                  contentWidth={Math.max(width - 50, 240)}
                />
              </View>
              <ArticleActivationCtaSection article={article} redirectPath={articlePath} />
            </Card.Content>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function ArticleBackButton({
  colors,
  onPress,
  styles,
}: {
  colors: ReturnType<typeof useThemedColors>
  onPress: () => void
  styles: ReturnType<typeof createStyles>
}) {
  return (
    <View style={styles.topBar}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={i18nT('shared:app.tabs.article.id.vernutsya_nazad_83adf0e0')}
        style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
      >
        <Feather name="arrow-left" size={18} color={colors.text} />
        <Text style={styles.backButtonText}>{i18nT('shared:app.tabs.article.id.nazad_0a43c186')}</Text>
      </Pressable>
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    loader: {
      flex: 1,
    },
    topBar: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 4,
      backgroundColor: colors.background,
    },
    backButton: {
      minHeight: 44,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 20,
      paddingHorizontal: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    backButtonPressed: {
      opacity: 0.82,
    },
    backButtonText: {
      color: colors.text,
      fontSize: 14,
      fontWeight: '700',
    },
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
    richTextWrap: {
      marginTop: 16,
    },
  })
