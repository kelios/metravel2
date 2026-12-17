import Feather from '@expo/vector-icons/Feather'
import { useLocalSearchParams, type Href } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import ResponsiveContainer from '@/components/layout/ResponsiveContainer'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { WALK_DECK_TITLES } from '@/data/walkGames/deckTitles'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildCanonicalUrl, buildOgImageUrl } from '@/utils/seo'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'
import GamesPdfButton from './GamesPdfButton'
import { GameStamp, GamesSection, gameCardStyles } from './GamesUi.web'
import RoadQuizScreen from './RoadQuizScreen'
import RoadQuizSection from './RoadQuizSection'
import WalkDeckPanel from './WalkDeckPanel'
import { readGameSession } from './gameSessionStorage'
import { useGamesMediaManifest, type RouteTaskEdition, type WalkDeck } from './gamesMedia'

const { spacing } = DESIGN_TOKENS
// Три карточки в ряд с кнопками «Играть» и «PDF» в одну строку.
const CATALOG_MAX_WIDTH = 1200
/** Язык содержания игр; оговорку о нём показываем, только когда интерфейс на другом языке (#4297). */
const GAMES_CONTENT_LOCALE = 'ru'

/**
 * Колода с раундом, открытым в этой вкладке: «Продолжить» ведёт к ней с верха хаба (#4297).
 * Когда игрок уходит из раунда к описанию, «Продолжить игру: <колода>» есть у самой колоды —
 * кнопка хаба с тем же именем исчезает (#3731: различимые имена действий).
 */
function useResumableDeck(decks: WalkDeck[] | undefined) {
  const [deck, setDeck] = useState<WalkDeck | null>(null)
  useEffect(() => {
    setDeck(decks?.find(item => readGameSession({ kind: 'deck-view', id: item.id, edition: item.dataUrl }) === 'round') ?? null)
  }, [decks])
  const leaveRound = useCallback((id: string) => setDeck(current => current?.id === id ? null : current), [])
  return [deck, leaveRound] as const
}

function RouteTaskCard({ edition }: { edition: RouteTaskEdition }) {
  const { t } = useTranslation()
  const colors = useThemedColors()

  return (
    <LinkPressable
      href={`${edition.travelPath}#description` as Href}
      style={[gameCardStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={gameCardStyles.head}>
        <GameStamp icon="flag" tone="info" />
        <View style={gameCardStyles.headText}>
          <Body variant="small" muted>{t('gamesStatic:routeTasksTitle')}</Body>
          <Heading level={3} lang={edition.locale} style={gameCardStyles.title}>{edition.title}</Heading>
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

function scrollToDeck(id: string) {
  const node = document.getElementById(`walk-game-deck-${id}`)
  node?.scrollIntoView({ block: 'start' })
  node?.focus({ preventScroll: true })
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
  const { data, isError, isPending, refetch } = useGamesMediaManifest()
  const [resumableDeck, leaveDeckRound] = useResumableDeck(isQuiz ? undefined : data?.decks)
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
            <Button label={t('gamesStatic:retry')} variant="outline" onPress={() => { void refetch() }} />
          </View>
        )}

        {data && (isQuiz ? <RoadQuizScreen quiz={data.quizzes.find(topic => topic.id === quiz)} /> : (
          <>
            {resumableDeck && (
              <View style={styles.action}>
                <Button
                  label={t('gamesStatic:deckAction', { action: t('gamesStatic:resumeRound'), deck: WALK_DECK_TITLES[resumableDeck.id] })}
                  icon={<Feather name="play" size={18} color={colors.textOnPrimary} aria-hidden />}
                  onPress={() => scrollToDeck(resumableDeck.id)}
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
                    {data.decks.map(deck => <WalkDeckPanel key={deck.dataUrl} deck={deck} onLeaveRound={leaveDeckRound} />)}
                    {data.routeTasks.map(edition => <RouteTaskCard key={edition.id} edition={edition} />)}
                  </View>
                )}
            </GamesSection>

            <GamesSection icon="printer" title={t('gamesStatic:printTitle')} hint={t('gamesStatic:printNote')}>
              {data.collections.length === 0 ? <Body muted>{t('gamesStatic:empty')}</Body> : (
                <View style={gameCardStyles.grid}>
                  {data.collections.map(book => (
                    <View
                      key={book.id}
                      style={[gameCardStyles.card, styles.book, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    >
                      <View style={[gameCardStyles.head, styles.bookInfo]}>
                        <GameStamp icon="edit-3" tone="success" />
                        <View style={gameCardStyles.headText}>
                          <Heading level={3} lang="ru" style={gameCardStyles.title}>{book.title}</Heading>
                          <Body variant="small" muted>{t('gamesStatic:bookFormat', { count: formatInteger(book.sheetCount) })}</Body>
                        </View>
                      </View>
                      <GamesPdfButton
                        url={book.pdfUrl}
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
