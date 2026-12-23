import Feather from '@expo/vector-icons/Feather'
import { useLocalSearchParams } from 'expo-router'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import ResponsiveContainer from '@/components/layout/ResponsiveContainer'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { gameEntrySource, type GameSource } from '@/utils/gameAnalytics'
import { buildCanonicalUrl, buildOgImageUrl } from '@/utils/seo'
import { DEFAULT_OG_IMAGE_PATH } from '@/utils/seoRoutes/staticRoutes'
import GameColoringPage from './GameColoringPage'
import { GAME_PAGE_MAX_WIDTH } from './GameIntro'
import GamePageHeading, { GamePageHeadingProvider, useGamePageHeadingOwner } from './GamePageHeading'
import GamePlayPage from './GamePlayPage'
import GameRoadBingoPage from './GameRoadBingoRuntime'
import GameHuntPage from './GameHuntRuntime'
import GameRouteTasksPage from './GameRouteTasksPage'
import GameWorksheetPage from './GameWorksheetPage'
import MiniGamePage from './MiniGamePage'
import type { GameActivity } from './gameActivity'
import { isColoringSheet, pinnedColoringContext } from './gameColoringNextStep'
import { parseGameEntry, type GameEntry } from './gameActivityAddress'
import { reportGameActivityEvent, type GameActivityContext } from './gameActivityApi'
import type { GameActivityLoaderPayload } from './gameActivityRouteLoader'
import { gameActivitySeo } from './gameActivitySeo'
import { gameActivityTitle } from './gameActivityText'
import { nextStepPublicContext, pickGameNextStep } from './gameNextStep'
import { useGameActivityPage } from './useGameActivityPage'
import { useGameActivitiesFor } from './useGameActivities'

const { spacing } = DESIGN_TOKENS

/** «Не найдено» (`games-round.md` → 6): видимый маркер и путь в каталог, а не пустой экран. */
function GameNotFound() {
  const { t } = useTranslation()
  return (
    <View style={styles.group} testID="game-not-found">
      <InstantSEO headKey="game-activity" title={t('gamesStatic:notFoundSeoTitle')} description={t('gamesStatic:notFoundText')}
        robots="noindex, nofollow" />
      <GamePageHeading>{t('gamesStatic:notFoundTitle')}</GamePageHeading>
      <Body muted>{t('gamesStatic:notFoundText')}</Body>
      <LinkPressable href="/games" style={styles.allGames}>
        <Body variant="strong">{t('gamesStatic:allGames')}</Body>
      </LinkPressable>
    </View>
  )
}

function GameActivityBody({ activity, entry, catalog, recommendationOnline, recommendationActivity, recommendationMetadataPending }: {
  activity: GameActivity; entry: GameEntry | null; catalog: GameActivity[] | undefined; recommendationOnline: boolean; recommendationActivity: GameActivity | null; recommendationMetadataPending: boolean
}) {
  // Источник входа: из адреса (каталог, статья), иначе по `referrer` загрузки документа.
  const { t } = useTranslation()
  const [source] = useState<GameSource>(() => entry?.source ?? gameEntrySource())
  const recommendationSource = isColoringSheet(activity) && recommendationActivity ? recommendationActivity : activity
  const contextCandidate = useMemo(() => recommendationOnline && recommendationActivity
    ? nextStepPublicContext(recommendationSource, entry) : null, [recommendationSource, entry, recommendationOnline, recommendationActivity])
  // A list/manifest shortcut must not trigger a speculative request. Lock the
  // first known public detail context for this page; a later metadata change
  // falls back to the catalog instead of issuing another contextual query.
  const contextRef = useRef<GameActivityContext | null>(null)
  const context = pinnedColoringContext(contextCandidate, contextRef.current)
  if (context && !contextRef.current) contextRef.current = context
  const contextualGames = useGameActivitiesFor(context)
  const related = context && !contextualGames.isError ? contextualGames.data?.activities : undefined
  const recommendationPending = recommendationMetadataPending
    || Boolean(context && contextualGames.isPending && !contextualGames.isError && contextualGames.fetchStatus !== 'paused')
  const nextStep = useMemo(() => pickGameNextStep(recommendationSource, entry, catalog, related, recommendationPending),
    [recommendationSource, entry, catalog, related, recommendationPending])
  const seo = gameActivitySeo(activity)
  // Одно открытие на показ страницы: уточнение записи каталогом его не повторяет (тело с `key` занятия).
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    if (activity.kind !== 'worksheet') reportGameActivityEvent(activity, 'open', source)
  }, [activity, source])

  return (
    <>
      <InstantSEO
        headKey="game-activity"
        title={seo.title}
        description={seo.description}
        canonical={buildCanonicalUrl(seo.canonical)}
        image={seo.image ?? buildOgImageUrl(DEFAULT_OG_IMAGE_PATH)}
        imageAlt={seo.imageAlt}
        ogType="website"
      />
      {activity.kind === 'quiz' || activity.kind === 'deck' ? <GamePlayPage activity={activity} source={source} nextStep={nextStep} />
        : activity.kind === 'coloring' ? <GameColoringPage activity={activity} source={source} nextStep={nextStep} />
          : activity.kind === 'worksheet' ? <GameWorksheetPage activity={activity} source={source} />
            : activity.kind === 'route-tasks' ? <GameRouteTasksPage activity={activity} /> : (
              <Suspense fallback={<Body aria-live="polite">{t('gamesStatic:activityLoading')}</Body>}>
                {activity.kind === 'mini-game'
                  ? <MiniGamePage key={activity.edition} activity={activity} source={source} nextStep={nextStep} />
                  : activity.kind === 'hunt'
                    ? <GameHuntPage key={activity.edition} activity={activity} source={source} />
                    : <GameRoadBingoPage key={activity.edition} activity={activity} source={source} />}
              </Suspense>
            )}
    </>
  )
}

/**
 * Страница занятия `/games/<slug>` (#4272). Занятие — из loader'а (серверный HTML), из каталога
 * и манифеста на клиенте. Викторина и колода играются здесь, лист и книжка раскраски скачиваются,
 * задания маршрута открываются со ссылкой на статью.
 */
export default function GameActivityScreen({ slug, loaderData }: { slug: unknown; loaderData: GameActivityLoaderPayload }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { from, travel } = useLocalSearchParams<{ from?: string; travel?: string }>()
  const entry = useMemo(() => parseGameEntry(from, travel), [from, travel])
  const { state, catalog, refetch, recommendationOnline, recommendationActivity, recommendationMetadataPending } = useGameActivityPage(slug, loaderData)
  const activity = state.status === 'found' ? state.activity : null
  // Заголовок шапки не зависит от сырого сегмента адреса: оболочка `games/[slug].html` и клиент
  // рисуют одно и то же (#4391). Крошка «Игры › <название>» читает его же (#4392).
  const heading = useGamePageHeadingOwner()
  useScreenHeader({ title: activity ? gameActivityTitle(activity).text : t('gamesStatic:title'), titleInContent: heading.inContent })
  const bottom = useScrollBottomPadding(spacing.lg)
  const showContentLanguageNote = activity !== null && activity.kind !== 'worksheet' && getActiveLocale() !== activity.contentLocale

  return (
    <GamePageHeadingProvider value={heading.claim}>
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: asBottomDimension(bottom) }}>
        <ResponsiveContainer maxWidth={GAME_PAGE_MAX_WIDTH} style={styles.content}>
          <LinkPressable href="/games" style={styles.crumb}>
            <Feather name="chevron-left" size={18} color={colors.primaryText} aria-hidden />
            <Body variant="small" color={colors.primaryText}>{t('gamesStatic:allGames')}</Body>
          </LinkPressable>
          {state.status === 'loading' && <Body aria-live="polite">{t('gamesStatic:activityLoading')}</Body>}
          {state.status === 'error' && (
            <View style={styles.group}>
              <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
              <Button label={t('gamesStatic:retry')} variant="soft" size="sm" onPress={refetch} />
            </View>
          )}
          {state.status === 'needs_network' && <Body accessibilityRole="alert">{t('offline:gamesNeedNetwork')}</Body>}
          {state.status === 'not_found' && <GameNotFound />}
          {activity && <GameActivityBody key={activity.id} activity={activity} entry={entry} catalog={catalog} recommendationOnline={recommendationOnline} recommendationActivity={recommendationActivity} recommendationMetadataPending={recommendationMetadataPending} />}
          {showContentLanguageNote && <Body variant="small" muted>{t('gamesStatic:languageNote')}</Body>}
        </ResponsiveContainer>
      </ScrollView>
    </GamePageHeadingProvider>
  )
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingTop: spacing.sm },
  group: { gap: spacing.sm, alignItems: 'flex-start' },
  crumb: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, minHeight: 44 },
  allGames: { minHeight: 44, justifyContent: 'center' },
})
