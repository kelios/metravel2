import Feather from '@expo/vector-icons/Feather'
import { useLocalSearchParams, type Href } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import ResponsiveContainer from '@/components/layout/ResponsiveContainer'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { selectGameRecord, useGameProgressStore } from '@/stores/gameProgressStore'
import { buildTravelPath } from '@/utils/routePaths'
import { buildCanonicalUrl, buildOgImageUrl } from '@/utils/seo'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'
import GamesPdfButton from './GamesPdfButton'
import { GameStamp, GamesSection, gameCardStyles } from './GamesUi'
import RoadQuizScreen from './RoadQuizScreen'
import RoadQuizSection from './RoadQuizSection'
import WalkDeckPanel from './WalkDeckPanel'
import { gameEditionKey, gameProgressKey, gameSessionId, type GameActivity } from './gameActivity'
import { useGameCatalog } from './useGameActivities'
import { useGameProgressOwner } from './useGameProgressOwner'

const { spacing } = DESIGN_TOKENS
// Три карточки в ряд с кнопками «Играть» и «PDF» в одну строку.
const CATALOG_MAX_WIDTH = 1200
/** Язык содержания игр; оговорку о нём показываем, только когда интерфейс на другом языке (#4297). */
const GAMES_CONTENT_LOCALE = 'ru'

/**
 * Колода, которую игрок оставил в раунде: «Продолжить» ведёт к ней с верха хаба (#4297).
 * Когда игрок уходит из раунда к описанию, «Продолжить игру: <колода>» есть у самой колоды —
 * кнопка хаба с тем же именем исчезает (#3731: различимые имена действий).
 */
function useResumableDeck(decks: GameActivity[] | undefined) {
  const owner = useGameProgressOwner()
  const [deck, setDeck] = useState<GameActivity | null>(null)
  useEffect(() => {
    const progress = useGameProgressStore.getState()
    setDeck(decks?.find(item => {
      const record = selectGameRecord(owner, gameProgressKey(item))(progress)
      return record?.edition === gameEditionKey(item) && record.view === 'round'
    }) ?? null)
  }, [decks, owner])
  const leaveRound = useCallback((id: string) => setDeck(current => current && gameSessionId(current) === id ? null : current), [])
  return [deck, leaveRound] as const
}

/** Статья, к которой привязаны задания маршрута: задания открываются на её странице. */
function routeTaskTravelPath(activity: GameActivity): string | null {
  const slug = activity.bindings?.find(binding => binding.targetType === 'travel' && binding.travelSlug)?.travelSlug
  return slug ? buildTravelPath(slug) : null
}

type ColoringBook = GameActivity & { sheetCount: number; printUrl: string }

function isColoringBook(activity: GameActivity): activity is ColoringBook {
  return activity.kind === 'coloring' && activity.sheetCount !== null && activity.printUrl !== null
}

/**
 * Что показывает каталог первого выпуска. Задания маршрута — только с известной статьёй;
 * раскраска — только книжка (у неё известно число листов): листы живут в статьях, а их
 * страницы и рубрики появятся с каталогом #4271 и адресами #4272, #4273.
 */
function groupCatalog(activities: GameActivity[]) {
  return {
    quizzes: activities.filter(activity => activity.kind === 'quiz'),
    decks: activities.filter(activity => activity.kind === 'deck'),
    routeTasks: activities.filter(activity => activity.kind === 'route-tasks' && routeTaskTravelPath(activity) !== null),
    books: activities.filter(isColoringBook),
  }
}

function RouteTaskCard({ edition }: { edition: GameActivity }) {
  const { t } = useTranslation()
  const colors = useThemedColors()

  return (
    <LinkPressable
      href={`${routeTaskTravelPath(edition)}#description` as Href}
      style={[gameCardStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={gameCardStyles.head}>
        <GameStamp icon="flag" tone="info" />
        <View style={gameCardStyles.headText}>
          <Body variant="small" muted>{t('gamesStatic:routeTasksTitle')}</Body>
          <Heading level={3} lang={edition.contentLocale} style={gameCardStyles.title}>{edition.title}</Heading>
        </View>
      </View>
      <Body variant="small">{t('gamesStatic:routeTasksCardNote')}</Body>
      <View style={[gameCardStyles.footer, styles.linkRow]}>
        <Body variant="strong" color={colors.primaryText}>{t('gamesStatic:routeOpen')}</Body>
        <Feather name="arrow-right" size={18} color={colors.primaryText} aria-hidden />
      </View>
    </LinkPressable>
  )
}

export default function WalkGamesScreen() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const { quiz } = useLocalSearchParams<{ quiz?: string }>()
  const hydrationReady = useHydrationReady()
  const isQuiz = hydrationReady && typeof quiz === 'string' && quiz.length > 0
  const title = t('gamesStatic:title')
  useScreenHeader({ title: isQuiz ? t('gamesStatic:quizTitle') : title })
  const bottom = useScrollBottomPadding(spacing.lg)
  const { data: activities, isError, isPending, refetch } = useGameCatalog()
  const data = useMemo(() => activities && groupCatalog(activities), [activities])
  const [resumableDeck, leaveDeckRound] = useResumableDeck(isQuiz ? undefined : data?.decks)
  // «Продолжить игру» просит колоду показаться и принять фокус; счётчик повторяет просьбу.
  const [deckFocus, setDeckFocus] = useState({ id: '', request: 0 })
  const showContentLanguageNote = getActiveLocale() !== GAMES_CONTENT_LOCALE
  // #4296: SSR-заголовок `/games` не переживает клиентский переход — head ставит экран из той же записи.
  const seo = resolveStaticRouteSeo('/games', t)

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: asBottomDimension(bottom) }}>
      {seo && (
        <InstantSEO
          headKey="games"
          title={seo.title}
          description={seo.description}
          canonical={buildCanonicalUrl(seo.canonicalRoute)}
          image={buildOgImageUrl(seo.imagePath)}
          imageAlt={seo.title}
          imageWidth={seo.imageWidth}
          imageHeight={seo.imageHeight}
          ogType="website"
        />
      )}
      <ResponsiveContainer maxWidth={isQuiz ? 800 : CATALOG_MAX_WIDTH} style={isQuiz ? styles.content : styles.catalog}>
        {!isQuiz && (
          <View style={styles.header}>
            <Heading level={1}>{title}</Heading>
            <Body muted>{t('gamesStatic:subtitle')}</Body>
          </View>
        )}

        {isPending && <Body aria-live="polite">{isQuiz ? t('gamesStatic:quizLoading') : t('gamesStatic:loading')}</Body>}
        {!data && isError && (
          <View style={styles.error}>
            <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
            <Button label={t('gamesStatic:retry')} variant="outline" onPress={refetch} />
          </View>
        )}

        {data && (isQuiz ? <RoadQuizScreen quiz={data.quizzes.find(topic => gameSessionId(topic) === quiz || topic.id === quiz)} /> : (
          <>
            {resumableDeck && (
              <View style={styles.action}>
                <Button
                  label={t('gamesStatic:deckAction', { action: t('gamesStatic:resumeRound'), deck: resumableDeck.title })}
                  icon={<Feather name="play" size={18} color={colors.textOnPrimary} aria-hidden />}
                  onPress={() => setDeckFocus(current => ({ id: gameSessionId(resumableDeck), request: current.request + 1 }))}
                />
              </View>
            )}
            <RoadQuizSection quizzes={data.quizzes} />

            <GamesSection
              icon="map"
              title={t('gamesStatic:walkTitle')}
              hint={data.decks.length > 0 ? t('gamesStatic:walkNote') : undefined}
            >
              {data.decks.length === 0 && data.routeTasks.length === 0
                ? <Body muted>{t('gamesStatic:walkEmpty')}</Body>
                : (
                  <View style={gameCardStyles.grid}>
                    {data.decks.map(deck => (
                      <WalkDeckPanel
                        key={deck.id}
                        deck={deck}
                        onLeaveRound={leaveDeckRound}
                        focusRequest={deckFocus.id === gameSessionId(deck) ? deckFocus.request : 0}
                      />
                    ))}
                    {data.routeTasks.map(edition => <RouteTaskCard key={edition.id} edition={edition} />)}
                  </View>
                )}
            </GamesSection>

            <GamesSection icon="printer" title={t('gamesStatic:printTitle')} hint={t('gamesStatic:printNote')}>
              {data.books.length === 0 ? <Body muted>{t('gamesStatic:empty')}</Body> : (
                <View style={gameCardStyles.grid}>
                  {data.books.map(book => (
                    <View
                      key={book.id}
                      style={[gameCardStyles.card, styles.book, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    >
                      <View style={[gameCardStyles.head, styles.bookInfo]}>
                        <GameStamp icon="edit-3" tone="success" />
                        <View style={gameCardStyles.headText}>
                          <Heading level={3} lang={book.contentLocale} style={gameCardStyles.title}>{book.title}</Heading>
                          <Body variant="small" muted>{t('gamesStatic:bookFormat', { count: formatInteger(book.sheetCount) })}</Body>
                        </View>
                      </View>
                      <GamesPdfButton
                        url={book.printUrl}
                        label={t('gamesStatic:downloadBook')}
                        analytics={{ activityId: book.id, kind: 'coloring', source: 'catalog', asset: 'book' }}
                      />
                    </View>
                  ))}
                </View>
              )}
            </GamesSection>

            {/* Одна оговорка о языке содержания вместо подписи в каждом разделе (#4297). */}
            {showContentLanguageNote && <Body variant="small" muted>{t('gamesStatic:languageNote')}</Body>}
          </>
        ))}
      </ResponsiveContainer>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { gap: spacing.xl, paddingTop: spacing.md },
  catalog: { gap: spacing.lg, paddingTop: spacing.md },
  header: { gap: spacing.xs },
  error: { gap: spacing.sm, alignItems: 'flex-start' },
  action: { alignSelf: 'flex-start' },
  linkRow: { gap: spacing.xs },
  book: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  bookInfo: { flexGrow: 1, flexBasis: 240 },
})
