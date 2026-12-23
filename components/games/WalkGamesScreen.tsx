import Feather from '@expo/vector-icons/Feather'
import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import { Suspense, useEffect, useMemo, useState, useCallback } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'

import { isKitKind } from '@/components/gameKit/types'
import { CATALOG_FILTER_PANEL } from '@/components/layout/catalogFilterPanelGeometry'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import ResponsiveContainer from '@/components/layout/ResponsiveContainer'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import LinkPressable from '@/components/ui/LinkPressable'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n'
import { getActiveLocale } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useOfflineGames } from '@/services/offline/useOfflineGames'
import { useGameProgressStore } from '@/stores/gameProgressStore'
import { buildTravelPath } from '@/utils/routePaths'
import { buildCanonicalUrl, buildOgImageUrl } from '@/utils/seo'
import { resolveStaticRouteSeo } from '@/utils/seoRoutes/staticRoutes'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import { webViewStyle } from '@/utils/webProps'
import GamePageHeading, { GamePageHeadingProvider, useGamePageHeadingOwner } from './GamePageHeading'
import CatalogReplay from './CatalogReplayRuntime'
import GameCatalogControls from './GameCatalogControls'
import { filterGameCatalog, parseGameCatalogUrl, gameCatalogUrlParams, type GameCatalogFilters } from './gameCatalogFilters'
import { GAMES_CATALOG_LAYOUT } from './gamesCatalogLayout'
import { gameQueryKeys } from './gameQueryKeys'
import { hasCachedGameRound } from './cachedGameRound'
import GameCardLink, { GameKindTile, useGameCardDescription } from './GameCardLink'
import GamesPdfButton from './GamesPdfButton'
import { GAME_KIND_LOOK, GAME_KIND_WORD_KEYS, GameToneTile, GamesSection, gameCardStyles } from './GamesUi'
import { GameCatalogCardHead, GameCatalogCardCue } from './GameCatalogCardParts'
import RoadKitSave from './RoadKitSave'
import RoadQuizSection, { QuizCatalogLink } from './RoadQuizSection'
import WalkDeckPanel from './WalkDeckPanel'
import { gameEditionKey, gameProgressKey, type GameActivity } from './gameActivity'
import { QUIZ_ROUND_SIZE } from './gamesMedia'
import type { GameProgressRecord } from '@/utils/games/gameProgressMerge'
import { GAME_CATEGORY_SLUGS, legacyQuizAddress } from './gameActivityAddress'
import { gameActivityHref, gameManifestPdfHref } from './gameActivityHref'
import { gameCoverMedia } from './gameCoverMedia'
import { gameActivityTitle, gameCatalogDurationLabel } from './gameActivityText'
import { gameCategoryCopy, gameCategoryPath } from './gameCategory'
import { useGameCatalog } from './useGameActivities'
import { useGameProgressOwner } from './useGameProgressOwner'
import { parseRoadBingo } from './roadBingo'

const { spacing } = DESIGN_TOKENS
/** Язык содержания игр; оговорку о нём показываем, только когда интерфейс на другом языке (#4297). */
const GAMES_CONTENT_LOCALE = 'ru'

/**
 * Колоды, которые игрок оставил в раунде (#4297): «Продолжить игру» сверху хаба ведёт на
 * страницу первой из них, а у каждой такой колоды «Играть» становится «Продолжить игру».
 * Читается после гидрации стора: SSR и первый рендер видят каталог без прогресса.
 */
export function catalogGameProgress(activity: GameActivity, records: Record<string, GameProgressRecord> | undefined): GameProgressRecord | undefined {
  const record = records?.[gameProgressKey(activity)]
  return record?.edition === gameEditionKey(activity) ? record : undefined
}

/**
 * Место под «Продолжить игру» держим только тому, у кого есть колода, брошенная в раунде.
 * Редакцию здесь не сверяем: она известна только с полным каталогом, а резерв нужен раньше,
 * чтобы кнопка не сдвинула каталог. Без начатой колоды над фильтрами нет пустой полосы.
 * Компромисс: у вошедшего на web владелец прогресса известен после проверки сессии; если
 * каталог успел раньше, резерв встанет следом одним сдвигом. Держать его до проверки сессии
 * значило бы вернуть полосу всем вошедшим и потом схлопывать её — это хуже.
 */
export function hasResumeCandidate(decks: readonly GameActivity[], records: Record<string, GameProgressRecord> | undefined): boolean {
  return decks.some(deck => records?.[gameProgressKey(deck)]?.view === 'round')
}

function useCatalogProgress() {
  const owner = useGameProgressOwner()
  // owner is null until hydration. Subscribe to the owner slice so a later server response updates cards.
  return useGameProgressStore(state => owner ? state.byOwner[owner]?.activities : undefined)
}

/** Старый адрес викторины `/games?quiz=<тема>` уводит на адрес занятия без записи в историю (#4272). */
function useLegacyQuizRedirect(quiz: string | string[] | undefined, ready: boolean): boolean {
  const target = ready && quiz !== undefined ? legacyQuizAddress(quiz) : null
  useEffect(() => {
    if (target) router.replace(target as Href)
  }, [target])
  return target !== null
}

/** Статья, к которой привязаны задания маршрута: без неё задания показать негде. */
function routeTaskTravelPath(activity: GameActivity): string | null {
  const slug = activity.bindings?.find(binding => binding.targetType === 'travel' && binding.travelSlug)?.travelSlug
  return slug ? buildTravelPath(slug) : null
}

type ColoringBook = GameActivity & { sheetCount: number; printUrl: string }

function isColoringBook(activity: GameActivity): activity is ColoringBook {
  return activity.kind === 'coloring' && activity.sheetCount !== null && activity.printUrl !== null
}

/** Published standalone sheets have canonical game pages. Legacy manifest-only
 * sheets remain in their articles; books keep their established card/PDF action. */
function isPublishedPrint(activity: GameActivity): boolean {
  return activity.origin === 'api' && (activity.kind === 'coloring' && !isColoringBook(activity) ||
    activity.kind === 'worksheet' && activity.printUrl !== null)
}

function isCatalogActivity(activity: GameActivity): boolean {
  return activity.kind === 'quiz' || activity.kind === 'deck' || activity.kind === 'bingo' || ((activity.kind === 'hunt' || activity.kind === 'mini-game') && activity.origin === 'api') ||
    isColoringBook(activity) || isPublishedPrint(activity) ||
    (activity.kind === 'route-tasks' && routeTaskTravelPath(activity) !== null)
}

/** The hub uses the same canonical activity cards as its category pages. */
function groupCatalog(activities: GameActivity[]) {
  return {
    quizzes: activities.filter(activity => activity.kind === 'quiz'),
    decks: activities.filter(activity => activity.kind === 'deck'),
    miniGames: activities.filter(activity => activity.kind === 'mini-game'),
    routeTasks: activities.filter(activity => activity.kind === 'route-tasks' && routeTaskTravelPath(activity) !== null),
    books: activities.filter(isColoringBook),
    bingo: activities.filter(activity => activity.kind === 'bingo'),
    hunts: activities.filter(activity => activity.kind === 'hunt' && activity.origin === 'api'),
    sheets: activities.filter(isPublishedPrint),
  }
}

function RouteTaskCard({ edition, completion, offline, showDuration }: { edition: GameActivity; completion?: string; offline: boolean; showDuration?: boolean }) {
  const { t } = useTranslation()
  const look = GAME_KIND_LOOK['route-tasks']
  const kindLabel = t('gamesStatic:routeTasksTitle')
  const note = t('gamesStatic:routeTasksCardNote')
  // Имя ссылки — «Открыть маршрут: …»; вид и примечание объявляются её описанием.
  const duration = showDuration ? gameCatalogDurationLabel(edition) : null
  const { description, idOf } = useGameCardDescription([kindLabel, note, completion, duration])

  return (
    <GameCardLink
      variant="catalog"
      href={(offline ? routeTaskTravelPath(edition) : null) ?? gameActivityHref(edition, { source: 'catalog' })}
      accessibilityLabel={t('gamesStatic:deckAction', { action: t('gamesStatic:routeOpen'), deck: edition.title })}
      description={description}
      style={gameCardStyles.cell}
    >
      <GameCatalogCardHead tile={<GameToneTile icon={look.icon} tone={look.tone} size={48} />}
        title={edition.title} lang={edition.contentLocale} eyebrow={kindLabel} eyebrowId={idOf(0)} tone={look.tone} />
      <Body nativeID={idOf(1)} variant="small">{note}</Body>
      {duration && <Body nativeID={idOf(3)} variant="small" muted>{duration}</Body>}
      <Body nativeID={idOf(2)} variant="small" numberOfLines={1} style={styles.completion}>{completion || " "}</Body>
      <GameCatalogCardCue label={t('gamesStatic:routeOpen')} />
    </GameCardLink>
  )
}

/** Published booklet opens its preview; a manifest-only booklet still opens its public PDF on web. */
function ColoringBookCard({ book, showDuration }: { book: ColoringBook; showDuration?: boolean }) {
  const { t } = useTranslation()
  const look = GAME_KIND_LOOK.coloring
  const format = t('gamesStatic:bookFormat', { count: formatInteger(book.sheetCount) })
  const pdf = Platform.OS === 'web' ? gameManifestPdfHref(book) : null
  const open = t('gamesStatic:slotOpen')
  const action = pdf ? `${open} ${t('gamesStatic:pdfShort')}` : open
  // Имя ссылки — «Открыть: …»; формат книжки объявляется её описанием.
  const duration = showDuration ? gameCatalogDurationLabel(book) : null
  const { description, idOf } = useGameCardDescription([format, duration])

  return (
    <GameCardLink
      variant="catalog"
      href={pdf ?? gameActivityHref(book, { source: 'catalog' })}
      documentLink={Boolean(pdf)}
      accessibilityLabel={t('gamesStatic:deckAction', { action, deck: book.title })}
      description={description}
      style={gameCardStyles.cell}
      trailingPlacement="corner"
      trailing={(
        <GamesPdfButton
          compact
          url={book.printUrl}
          documentTitle={book.title}
          label={t('gamesStatic:pdfShort')}
          accessibilityLabel={t('gamesStatic:deckAction', { action: t('gamesStatic:downloadBook'), deck: book.title })}
          analytics={{ activityId: book.id, kind: 'coloring', source: 'catalog', asset: 'book' }}
        />
      )}
    >
      <GameCatalogCardHead tile={<GameToneTile icon={look.icon} tone={look.tone} size={48} />}
        title={book.title} lang={book.contentLocale} eyebrow={format} eyebrowId={idOf(0)} tone={look.tone} />
      {duration && <Body nativeID={idOf(1)} variant="small" muted>{duration}</Body>}
      <GameCatalogCardCue label={action} />
    </GameCardLink>
  )
}

function PublishedActivityCard({ activity, showDuration }: { activity: GameActivity; showDuration?: boolean }) {
  const { t } = useTranslation()
  const label = gameActivityTitle(activity)
  const kindLabel = t(GAME_KIND_WORD_KEYS[activity.kind]) + (activity.kind === 'worksheet' ? ` · ${t('gamesStatic:pdfShort')} A4/A5` : '')
  const action = t('gamesStatic:slotOpen')
  const duration = showDuration ? gameCatalogDurationLabel(activity) : null
  const { description, idOf } = useGameCardDescription([kindLabel, activity.summary, duration])
  return (
    <GameCardLink variant="catalog" href={gameActivityHref(activity, { source: 'catalog' })}
      accessibilityLabel={t('gamesStatic:deckAction', { action, deck: label.text })}
      description={description} style={gameCardStyles.cell}>
      <GameCatalogCardHead tile={<GameKindTile kind={activity.kind} cover={gameCoverMedia(activity)} />}
        title={label.text} lang={label.lang} eyebrow={kindLabel} eyebrowId={idOf(0)} tone={GAME_KIND_LOOK[activity.kind].tone} />
      {!!activity.summary && <Body nativeID={idOf(1)} lang={activity.contentLocale} variant="small">{activity.summary}</Body>}
      {duration && <Body nativeID={idOf(2)} variant="small" muted>{duration}</Body>}
      <GameCatalogCardCue label={action} />
    </GameCardLink>
  )
}

export default function WalkGamesScreen() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const params = useLocalSearchParams()
  const { quiz, replay } = params
  // Expo may return a fresh array on each render for a repeated query
  // parameter. Drop ambiguous duplicates before using memo dependencies.
  const scalar = (value: string | string[] | undefined) => typeof value === 'string' ? value : undefined
  const q = scalar(params.q), mechanic = scalar(params.mechanic), situation = scalar(params.situation)
  const audience = scalar(params.audience), options = scalar(params.options), sort = scalar(params.sort)
  const urlFilters = useMemo(() => parseGameCatalogUrl({ q, mechanic, situation, audience, options, sort }),
    [q, mechanic, situation, audience, options, sort])
  const hydrationReady = useHydrationReady()
  const redirecting = useLegacyQuizRedirect(quiz, hydrationReady)
  const title = t('gamesStatic:catalogTitle')
  const [filters, setFilters] = useState<GameCatalogFilters>(urlFilters)
  useEffect(() => setFilters(urlFilters), [urlFilters])
  const changeFilters = useCallback((next: GameCatalogFilters) => {
    setFilters(next)
    router.setParams(gameCatalogUrlParams(next))
  }, [])
  const { isConnected, isInternetReachable } = useNetworkStatus()
  const saved = useOfflineGames()
  const offline = Platform.OS === 'web' ? !isConnected || isInternetReachable === false : saved.offline
  const queryClient = useQueryClient()
  // #4401: h1 хаба заявляет о себе экрану, как на странице занятия (#4392), — строка шапки на
  // телефоне становится подписью, и у скринридера один главный заголовок.
  const heading = useGamePageHeadingOwner()
  useScreenHeader({ title, titleInContent: heading.inContent })
  const bottom = useScrollBottomPadding(spacing.lg)
  // Фильтры колонкой слева — с той же ширины, что у каталогов квестов и мест. Каталог
  // рисуется только на клиенте (в статическом HTML его нет); ширину контейнера с
  // заголовком до гидратации держит critical CSS `GAMES_CATALOG_LAYOUT`.
  const { width } = useResponsive()
  const sidebar = Platform.OS === 'web' && width >= GAMES_CATALOG_LAYOUT.minWidth
  // #4306: на хабе раундов нет (они на `/games/<slug>`), поэтому занятия манифеста видны сразу,
  // а каталог вливается с ответом. «Продолжить игру» сверяет редакцию записи — только по полному
  // списку, иначе метка мигнула бы у колоды, чей двойник ещё в пути.
  const catalog = useGameCatalog({ manifestFirst: true, ...(saved.offline ? { enabled: false } : {}) })
  const { complete, refetch } = catalog
  const coverage = offline ? 'offline' : catalog.coverage ?? (complete === false ? 'loading' : 'complete')
  const isPending = saved.offline ? saved.pending : catalog.isPending
  const isError = !saved.offline && catalog.isError
  const activities = useMemo(() => {
    if (!saved.offline) return catalog.data
    if (saved.pending) return undefined
    const local = new Map(saved.activities.map(game => [game.id, game]))
    for (const game of catalog.data ?? []) if (!local.has(game.id)) local.set(game.id, game)
    return [...local.values()]
  }, [saved.offline, saved.pending, saved.activities, catalog.data])
  const games = useMemo(() => activities?.filter(isCatalogActivity), [activities])
  const matches = games && filterGameCatalog(games, filters)
  const locale = getActiveLocale()
  // worksOffline describes a game's rules, not whether its playable payload is on this device.
  const available = offline ? matches?.filter(game => {
    if (game.kind === 'hunt' || game.kind === 'worksheet' || game.kind === 'mini-game') return false
    if (game.kind === 'bingo') {
      // A web Bingo round needs the exact cached detail edition and valid payload.
      // Native saved packages do not yet include this format.
      if (saved.offline) return false
      const cached = queryClient.getQueryData<GameActivity>(gameQueryKeys.activity(game.id, locale))
      return cached?.id === game.id && cached.kind === 'bingo' &&
        gameEditionKey(cached) === gameEditionKey(game) && parseRoadBingo(cached.payload) !== null
    }
    return saved.activities.includes(game) || hasCachedGameRound(queryClient, game, locale)
  }) : matches
  const unavailable = offline ? matches?.filter(game => !available?.includes(game)) : undefined
  const data = available && groupCatalog(available)
  const allDecks = useMemo(() => activities?.filter(game => game.kind === 'deck'), [activities])
  const records = useCatalogProgress()
  const resumable = (complete && !offline ? allDecks ?? [] : []).filter(deck => catalogGameProgress(deck, records)?.view === 'round').map(deck => deck.id)
  const completionLabel = (activity: GameActivity): string | undefined => {
    const record = catalogGameProgress(activity, records)
    if (record?.status !== 'completed') return undefined
    return activity.kind === 'quiz' && record.bestScore !== null
      ? t('gamesStatic:catalogCompletedScore', { score: formatInteger(record.bestScore), total: formatInteger(QUIZ_ROUND_SIZE) })
      : t('gamesStatic:catalogCompleted')
  }
  const resumableDeck = data?.decks.find(deck => resumable.includes(deck.id))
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
      <ResponsiveContainer
        maxWidth={breakpointStyle(GAMES_CATALOG_LAYOUT, 'container', sidebar).maxWidth as number}
        style={styles.catalog}
        {...breakpointLayoutProps(GAMES_CATALOG_LAYOUT, 'container')}
      >
        <View style={styles.header}>
          <GamePageHeadingProvider value={heading.claim}>
            <GamePageHeading>{title}</GamePageHeading>
          </GamePageHeadingProvider>
          <Body muted>{t('gamesStatic:subtitle')}</Body>
          {Platform.OS !== 'web' && !offline && complete && games && <RoadKitSave games={games} />}
          {saved.offline && !saved.pending && saved.activities.length > 0 && <Body muted>{t('offline:gamesSaved')}</Body>}
          {saved.offline && !saved.pending && !games?.length && <Body muted>{t('offline:gamesNeedNetwork')}</Body>}
        </View>

        {hydrationReady && !redirecting && isKitKind(replay) && (
          <ErrorBoundary key={replay} fallback={<Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>}>
            <Suspense fallback={<Body aria-live="polite">{t('gamesStatic:activityLoading')}</Body>}>
              <CatalogReplay kind={replay} />
            </Suspense>
          </ErrorBoundary>
        )}

        {(isPending || redirecting) && <Body aria-live="polite">{t('gamesStatic:loading')}</Body>}
        {!data && isError && (
          <View style={styles.error}>
            <Body accessibilityRole="alert">{t('gamesStatic:loadError')}</Body>
            <Button label={t('gamesStatic:retry')} variant="soft" size="sm" onPress={refetch} />
          </View>
        )}

        {games && matches && data && !redirecting && (
          <>
            {!offline && filters.sort !== 'duration' && hasResumeCandidate(allDecks ?? [], records) && <View style={styles.resumeReserve} testID="games-resume-reserve">{resumableDeck && (
              <LinkPressable
                href={gameActivityHref(resumableDeck, { source: 'catalog' }) as Href}
                style={[styles.action, { backgroundColor: colors.primary }]}
              >
                <Feather name="play" size={18} color={colors.textOnPrimary} aria-hidden />
                <Body variant="strong" color={colors.textOnPrimary}>
                  {t('gamesStatic:deckAction', { action: t('gamesStatic:resumeRound'), deck: resumableDeck.title })}
                </Body>
              </LinkPressable>
            )}</View>}
            <View style={[styles.body, sidebar && styles.bodyWithSidebar]}>
            {sidebar && (
              <View style={styles.aside}>
                <GameCatalogControls layout="sidebar" games={games} filters={filters} count={matches.length} onChange={changeFilters} coverage={coverage} onRetry={refetch} />
              </View>
            )}
            <View style={styles.results}>
            {!sidebar && <GameCatalogControls layout="row" games={games} filters={filters} count={matches.length} onChange={changeFilters} coverage={coverage} onRetry={refetch} />}
            {offline && <Body accessibilityRole="alert">{t('gamesStatic:catalogOffline')}</Body>}
            {filters.sort === 'duration' ? (matches.length > 0 && (
              <GamesSection icon="clock" title={t('gamesStatic:catalogSortDuration')}>
                <View style={gameCardStyles.grid}>
                  {matches.map(activity => {
                    if (unavailable?.includes(activity)) return (
                      <View key={activity.id} style={[gameCardStyles.cell, styles.offlineCard, { borderColor: colors.border }]}>
                        <Heading level={3} lang={activity.contentLocale}>{activity.title}</Heading>
                        <Body muted>{gameCatalogDurationLabel(activity)}</Body>
                        <Body muted>{t('gamesStatic:catalogNeedsNetwork')}</Body>
                      </View>
                    )
                    if (activity.kind === 'quiz') return <QuizCatalogLink key={activity.id} quiz={activity}
                      completion={completionLabel(activity)} showDuration catalogGrid />
                    if (activity.kind === 'deck') return <WalkDeckPanel key={activity.id} deck={activity}
                      resumable={resumable.includes(activity.id)} completion={completionLabel(activity)} showDuration />
                    if (activity.kind === 'route-tasks') return <RouteTaskCard key={activity.id} edition={activity}
                      offline={saved.offline} completion={completionLabel(activity)} showDuration />
                    if (isColoringBook(activity)) return <ColoringBookCard key={activity.id} book={activity} showDuration />
                    return <PublishedActivityCard key={activity.id} activity={activity} showDuration />
                  })}
                </View>
              </GamesSection>
            )) : <>
            {data.quizzes.length > 0 && <RoadQuizSection quizzes={data.quizzes} completionLabel={completionLabel} />}

            {(data.decks.length > 0 || data.routeTasks.length > 0) && <GamesSection
              icon="map"
              title={t('gamesStatic:walkTitle')}
              hint={data.decks.length > 0 ? t('gamesStatic:walkNote') : undefined}
            >
              <View style={gameCardStyles.grid}>
                {data.decks.map(deck => <WalkDeckPanel key={deck.id} deck={deck} resumable={resumable.includes(deck.id)} completion={completionLabel(deck)} />)}
                {data.routeTasks.map(edition => <RouteTaskCard offline={saved.offline} key={edition.id} edition={edition} completion={completionLabel(edition)} />)}
              </View>
            </GamesSection>}

            {data.hunts.length > 0 && (
              <GamesSection icon="search" title={t('gamesStatic:huntKind')}>
                <View style={gameCardStyles.grid}>
                  {data.hunts.map(activity => <PublishedActivityCard key={activity.id} activity={activity} />)}
                </View>
              </GamesSection>
            )}

            {data.bingo.length > 0 && (
              <GamesSection icon="check-square" title={t('gamesStatic:bingoKind')}>
                <View style={gameCardStyles.grid}>
                  {data.bingo.map(activity => <PublishedActivityCard key={activity.id} activity={activity} />)}
                </View>
              </GamesSection>
            )}

            {(data.books.length > 0 || data.sheets.length > 0) && (
              <GamesSection icon="printer" title={t('gamesStatic:printTitle')} hint={data.sheets.some(activity => activity.kind === 'worksheet') ? undefined : t('gamesStatic:printNote')}>
                <View style={gameCardStyles.grid}>
                  {data.books.map(book => <ColoringBookCard key={book.id} book={book} />)}
                  {data.sheets.map(activity => <PublishedActivityCard key={activity.id} activity={activity} />)}
                </View>
              </GamesSection>
            )}
            {data.miniGames.length > 0 && (
              <GamesSection icon="grid" title={t('gamesStatic:miniTitle')}>
                <View style={gameCardStyles.grid}>
                  {data.miniGames.map(game => <PublishedActivityCard key={game.id} activity={game} />)}
                </View>
              </GamesSection>
            )}
            {unavailable && unavailable.length > 0 && (
              <View style={gameCardStyles.grid}>
                {unavailable.map(game => (
                  <View key={game.id} style={[gameCardStyles.cell, styles.offlineCard, { borderColor: colors.border }]}>
                    <Heading level={3} lang={game.contentLocale}>{game.title}</Heading>
                    <Body muted>{t('gamesStatic:catalogNeedsNetwork')}</Body>
                  </View>
                ))}
              </View>
            )}

            </>}

            {/* Одна оговорка о языке содержания вместо подписи в каждом разделе (#4297). */}
            {showContentLanguageNote && <Body variant="small" muted>{t('gamesStatic:languageNote')}</Body>}
            </View>
            </View>
          </>
        )}
        <View style={styles.categoryBlock}>
          <Heading level={2}>{t('gamesStatic:catalogCategories')}</Heading>
          <View style={styles.categoryLinks}>
            {GAME_CATEGORY_SLUGS.map(category => (
              <LinkPressable key={category} href={gameCategoryPath(category)} style={styles.categoryLink}>
                <Body color={colors.primaryText}>{gameCategoryCopy(category, t).title}</Body>
              </LinkPressable>
            ))}
          </View>
        </View>
      </ResponsiveContainer>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  catalog: { gap: spacing.lg, paddingTop: spacing.md },
  header: { gap: spacing.xs },
  error: { gap: spacing.sm, alignItems: 'flex-start' },
  body: { gap: spacing.lg },
  bodyWithSidebar: { flexDirection: 'row', alignItems: 'flex-start', gap: CATALOG_FILTER_PANEL.wideGap },
  aside: {
    width: CATALOG_FILTER_PANEL.regularWidth,
    flexShrink: 0,
    // Фильтры остаются под рукой, пока листается каталог.
    ...Platform.select({ web: webViewStyle({ position: 'sticky', top: spacing.md }) }),
  },
  results: { flex: 1, minWidth: 0, gap: spacing.lg },
  action: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs,
    minHeight: DESIGN_TOKENS.touchTarget.minHeight, paddingHorizontal: spacing.md, borderRadius: DESIGN_TOKENS.radii.pill,
  },
  offlineCard: { opacity: 0.6, borderWidth: 1, borderRadius: DESIGN_TOKENS.radii.lg, padding: spacing.md, gap: spacing.xs },
  categoryBlock: { gap: spacing.sm },
  categoryLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  categoryLink: { minHeight: DESIGN_TOKENS.touchTarget.minHeight, justifyContent: 'center' },
  completion: { lineHeight: 20, minHeight: 20 },
  resumeReserve: { minHeight: DESIGN_TOKENS.touchTarget.minHeight },
})
