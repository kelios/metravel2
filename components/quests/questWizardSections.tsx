import React, { Suspense } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import QuestContentText from './QuestContentText'
import { QuestPageColumns } from './QuestPageColumns'

import Button, { type ButtonProps } from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import ShareQuestResultSheet, {
  type QuestResultShareSubject,
} from '@/components/quests/ShareQuestResultSheet'
import { canRenderBelkrajWidget } from '@/components/belkraj/belkrajAvailability'
import { BadgeUnlockToast } from '@/components/achievements'
import { useThemedColors } from '@/hooks/useTheme'
import { useQuestCompletionMeta } from '@/hooks/useQuestCompletionMeta'
import QuestFinaleInviteAction from './QuestFinaleInviteAction'
import QuestIntroLinks from './QuestIntroLinks'
import QuestNextStepSection from './QuestNextStepSection'
import QuestGamesSlot from './QuestGamesSlot'
import { questSlotPlacement } from '@/components/games/slot/slotPlacement'
import QuestPioneerBlock from './QuestPioneerBlock'
import QuestProgressPendingNotice from './QuestProgressPendingNotice'
import QuestReviewSection from './QuestReviewSection'
import QuestFinaleVideo from './QuestFinaleVideo'
import type { QuestMapApp } from './questWizardHelpers'
import type { QuestMapRouteMode } from './questMapPresentation'

import {
  BelkrajWidgetLazy,
  QuestFullMapLazy,
} from './questWizardMedia'
import { translate as i18nT, translatePlural } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'


type PointLike = {
  id?: string
  title?: string
  image?: unknown
  lat: number
  lng: number
}

type CityLike = {
  name?: string
  lat: number
  lng: number
  countryCode?: string
}

type FinaleLike = {
  text: string
  video?: any
  poster?: any
}

type SharedProps = {
  colors: any
  styles: any
}

export function QuestDesktopMapPanel({
  colors: _colors,
  styles,
  currentStep,
  steps,
  compactDesktopLayout,
  useWideInlineLayout,
  desktopNavExpanded,
  setDesktopNavExpanded,
  showMap,
  toggleMap,
  openCurrentStepInMap,
  copyCurrentStepCoords,
  activeStepIndex,
  closeLoopRoute = false,
  routeMode,
  walkTailTrack = null,
  walkTailMeters = null,
  sharedRoute,
  deferMapUntilVisible = false,
}: SharedProps & {
  currentStep: PointLike
  steps: PointLike[]
  compactDesktopLayout: boolean
  useWideInlineLayout: boolean
  desktopNavExpanded: boolean
  setDesktopNavExpanded: React.Dispatch<React.SetStateAction<boolean>>
  showMap: boolean
  toggleMap: () => void
  openCurrentStepInMap: (app: QuestMapApp) => void
  copyCurrentStepCoords: () => void
  activeStepIndex?: number
  /** Кольцевой квест: карта и экспорт замыкают маршрут «финиш → старт». */
  closeLoopRoute?: boolean
  routeMode?: QuestMapRouteMode
  walkTailTrack?: readonly [number, number][] | null
  walkTailMeters?: number | null
  sharedRoute?: import('./useQuestRouteGeometry').QuestRouteGeometryState
  deferMapUntilVisible?: boolean
}) {
  const navToggleA11yProps: object = Platform.OS === 'web' ? { 'aria-expanded': desktopNavExpanded } : {}
  const mapHeight = useWideInlineLayout ? (compactDesktopLayout ? 460 : 520) : 360
  const fallback = <QuestMapSkeleton height={deferMapUntilVisible ? mapHeight : undefined} />
  return (
    <View
      style={[
        styles.fullMapSection,
        useWideInlineLayout && (compactDesktopLayout ? styles.compactDesktopSide : styles.desktopSide),
      ]}
    >
      {useWideInlineLayout && currentStep.id !== 'intro' && (
        <View style={styles.mapTopControls}>
          <View style={styles.navRow}>
            <Pressable
              style={styles.navButton}
              onPress={() => openCurrentStepInMap(Platform.OS === 'ios' ? 'apple' : 'google')}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={i18nT('quests:components.quests.questWizardSections.otkryt_navigatsiyu_d146fb23')}
            >
              <View style={styles.navButtonSurface}>
                <Text style={styles.navButtonText}>{i18nT('quests:components.quests.questWizardSections.navigatsiya_7f87f2af')}</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.navToggle}
              onPress={() => setDesktopNavExpanded((value) => !value)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ expanded: desktopNavExpanded }}
              {...navToggleA11yProps}
              accessibilityLabel={desktopNavExpanded ? i18nT('quests:components.quests.questWizardSections.skryt_varianty_navigatsii_6e9ab15c') : i18nT('quests:components.quests.questWizardSections.pokazat_varianty_navigatsii_60e8c5e0')}
            >
              <View style={styles.navToggleSurface}>
                <Text style={styles.navToggleText}>{desktopNavExpanded ? '▲' : '▼'}</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.coordsButton}
              onPress={copyCurrentStepCoords}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={i18nT('quests:components.quests.questWizardSections.kopirovat_koordinaty_value1_value2_60440820', { value1: currentStep.lat.toFixed(4), value2: currentStep.lng.toFixed(4) })}
            >
              <View style={styles.coordsButtonSurface}>
                <Text style={styles.coordsButtonText}>{currentStep.lat.toFixed(4)}, {currentStep.lng.toFixed(4)}</Text>
              </View>
            </Pressable>
            {Boolean(currentStep.image) && (
              <Pressable
                style={styles.photoToggle}
                onPress={toggleMap}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showMap ? i18nT('quests:components.quests.questWizardSections.skryt_foto_50539a5e') : i18nT('quests:components.quests.questWizardSections.pokazat_foto_e60f3e8b')}
              >
                <Text style={styles.photoToggleText}>{showMap ? i18nT('quests:components.quests.questWizardSections.skryt_foto_50539a5e') : i18nT('quests:components.quests.questWizardSections.foto_e73dc2af')}</Text>
              </Pressable>
            )}
          </View>
          {desktopNavExpanded && (
            <View style={styles.navDropdown}>
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('google'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.google_maps_0f9e8da2')}</Text></Pressable>
              {Platform.OS === 'ios' && (<Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('apple'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.apple_maps_2428622f')}</Text></Pressable>)}
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('organic'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.organic_maps_6ac256f3')}</Text></Pressable>
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('waze'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.waze_31869b49')}</Text></Pressable>
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('yandex'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.yandeks_navigator_2bb0ac00')}</Text></Pressable>
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('mapsme'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.maps_me_e9291555')}</Text></Pressable>
              <Pressable style={styles.navOption} accessibilityRole="button" onPress={() => { openCurrentStepInMap('osm'); setDesktopNavExpanded(false) }}><Text style={styles.navOptionText}>{i18nT('quests:components.quests.questWizardSections.openstreetmap_b6740d2b')}</Text></Pressable>
            </View>
          )}
        </View>
      )}

      {routeMode ? (
        <Suspense fallback={<QuestMapSkeleton />}>
          <QuestFullMapLazy
            {...(deferMapUntilVisible ? { deferUntilVisible: true } : {})}
            steps={steps}
            closeLoop={closeLoopRoute}
            routeMode={routeMode}
            walkTailTrack={walkTailTrack}
            walkTailMeters={walkTailMeters}
            sharedRoute={sharedRoute}
            height={mapHeight}
            title={i18nT('quests:components.quests.questWizardSections.karta_kvesta_159fe057')}
            activeStepIndex={activeStepIndex}
            // На native превью-карта внутри вертикального ScrollView не должна
            // перехватывать свайп страницы (F-7): панорамирование — только в
            // fullscreen. На web скролл-конфликта нет, карта остаётся интерактивной.
            interactive={Platform.OS === 'web'}
          />
        </Suspense>
      ) : (
        fallback
      )}
    </View>
  )
}

// One availability gate for the inline card, desktop rail and compact sidebar.
// Unsupported countries render no excursions section instead of substituting a city.
function useQuestExcursionSlots(city: CityLike | undefined, title: string) {
  const points = React.useMemo(
    () => city ? [{ id: 1, address: city.name ?? title, lat: city.lat, lng: city.lng }] : [],
    [city, title],
  )
  const showWidget = Boolean(city) && canRenderBelkrajWidget(points, city?.countryCode)
  return { points, showWidget }
}

function QuestExcursionsCard({ styles, city, slots }: {
  styles: SharedProps['styles']
  city?: CityLike
  slots: ReturnType<typeof useQuestExcursionSlots>
}) {
  const { points, showWidget } = slots
  return (
    <View style={styles.excursionsCard}>
      <View style={styles.excursionsHeader}>
        <Text style={styles.excursionsTitle}>{i18nT('quests:components.quests.questWizardSections.ekskursii_ryadom_46600fc1')}</Text>
        <Text style={styles.excursionsSubtitle}>{i18nT('quests:components.quests.questWizardSections.otkroyte_bolshe_s_mestnymi_gidami_048b2051')}</Text>
      </View>
      {showWidget && (
        <Suspense fallback={null}>
          <BelkrajWidgetLazy points={points} countryCode={city?.countryCode} className="belkraj-slot" />
        </Suspense>
      )}
    </View>
  )
}

type ExcursionsColumnsProps = SharedProps & {
  children: React.ReactNode
  city?: CityLike
  title: string
  enabled: boolean
  introActive?: boolean
}

function QuestWebExcursionsColumns({ children, styles, city, title, enabled, introActive }: ExcursionsColumnsProps) {
  const slots = useQuestExcursionSlots(city, title)
  const hasPromotion = enabled && slots.showWidget
  return (
    <QuestPageColumns
      hasPromotion={hasPromotion}
      promotion={hasPromotion ? (
        <View testID="quest-excursions-section">
          <QuestExcursionsCard styles={styles} city={city} slots={slots} />
        </View>
      ) : null}
    >
      {children}
      {introActive && <QuestIntroLinks />}
    </QuestPageColumns>
  )
}

/** Keep the reading host stable; only web delegates its existing provider to the shared rail. */
export function QuestExcursionsColumns(props: ExcursionsColumnsProps) {
  return Platform.OS === 'web' ? <QuestWebExcursionsColumns {...props} /> : <>{props.children}</>
}

// Render one excursions card only when the remaining provider is available.
export function QuestExcursionsInline({
  styles,
  city,
  title,
}: SharedProps & {
  city: CityLike
  title: string
}) {
  const slots = useQuestExcursionSlots(city, title)

  if (!slots.showWidget) return null

  return (
    <View style={styles.excursionsSection} testID="quest-excursions-section">
      <View style={styles.excursionsDivider} />
      <QuestExcursionsCard styles={styles} city={city} slots={slots} />
    </View>
  )
}

export function QuestCompactExcursions({
  styles,
  city,
  title,
}: SharedProps & {
  city: CityLike
  title: string
}) {
  const { points, showWidget } = useQuestExcursionSlots(city, title)

  if (!showWidget) return null

  return (
    <View style={styles.compactExcursionsSection} testID="quest-compact-excursions">
      <View style={styles.compactExcursionsHeader}>
        <Text style={styles.excursionsTitle}>{i18nT('quests:components.quests.questWizardSections.ekskursii_ryadom_46600fc1')}</Text>
        <Text style={styles.excursionsSubtitle}>{i18nT('quests:components.quests.questWizardSections.otkroyte_bolshe_s_mestnymi_gidami_048b2051')}</Text>
      </View>
      {showWidget && (
        <Suspense fallback={null}>
          <BelkrajWidgetLazy
            points={points}
            countryCode={city.countryCode}
            className="belkraj-slot"
          />
        </Suspense>
      )}
    </View>
  )
}

function QuestFinaleCompletionLine({
  styles,
  questId,
  questNumericId,
}: {
  styles: any
  questId: string
  questNumericId?: number
}) {
  const { completionsCount } = useQuestCompletionMeta(questId, questNumericId)
  if (completionsCount <= 0) return null
  return (
    <Text style={[styles.completionText, { opacity: 0.85 }]}>
      {i18nT('quests:components.quests.questWizardSections.completionCountWithYou', { count: completionsCount })}</Text>
  )
}

function QuestFinaleFeedback({
  questId,
  questNumericId,
  cityId,
}: {
  questId?: string
  questNumericId?: number
  cityId?: string
}) {
  if (!questId) return null

  return (
    <QuestReviewSection
      questId={questId}
      questNumericId={questNumericId}
      cityId={cityId}
    />
  )
}

/** Возврат к точкам: одна кнопка и для недособранного финала, и для частичного прохождения. */
function QuestFinaleContinueButton({
  onContinue,
  testID,
  variant,
  size,
  style,
}: {
  onContinue?: () => void
  testID?: string
} & Pick<ButtonProps, 'variant' | 'size' | 'style'>) {
  if (!onContinue) return null
  const label = i18nT('quests:components.quests.questWizardSections.prodolzhit_kvest_4cc1b452')
  return (
    <Button label={label} onPress={onContinue} variant={variant} size={size} style={style} testID={testID} />
  )
}

/** Кнопка «Поделиться результатом» + лист шаринга и «Позвать друга» (#3230).
 *  Показывается только за засчитанное прохождение — это и есть эмоциональный
 *  пик, ради которого замыкается вирусная петля ([INV2-02], #1472). */
function QuestFinaleShareAction({
  styles,
  questId,
  questNumericId,
  questTitle,
  cityId,
  completedCount,
  stepsCount,
  completionFinishedAt,
}: {
  styles: any
  questId: string
  questNumericId?: number
  questTitle: string
  cityId?: string
  completedCount: number
  stepsCount: number
  completionFinishedAt: number | null
}) {
  const colors = useThemedColors()
  const [shareVisible, setShareVisible] = React.useState(false)

  const subject = React.useMemo<QuestResultShareSubject>(
    () => ({
      questId: questNumericId ?? 0,
      questSlug: questId,
      questTitle,
      cityId,
      pointsDone: completedCount,
      pointsTotal: stepsCount,
      finishedAt: completionFinishedAt,
    }),
    [questNumericId, questId, questTitle, cityId, completedCount, stepsCount, completionFinishedAt],
  )

  const label = i18nT('questShareStatic:finaleShare.button')
  return (
    <View style={styles.finaleShareButton} testID="quest-finale-actions">
      <ButtonGroup align="center">
        <QuestFinaleInviteAction questId={questId} questTitle={questTitle} cityId={cityId} />
        <Button
          label={label}
          onPress={() => setShareVisible(true)}
          icon={<Feather name="share-2" size={16} color={colors.textOnPrimary} />}
          testID="quest-finale-share"
        />
      </ButtonGroup>
      <ShareQuestResultSheet
        visible={shareVisible}
        onClose={() => setShareVisible(false)}
        subject={subject}
      />
    </View>
  )
}

export function QuestFinalePanel({
  colors: _colors,
  styles,
  finale,
  questFinished,
  questCompleted,
  completionState,
  onRetryCompletion,
  stepsMissingForCompletion,
  finishedEarly,
  completionFinishedAt,
  completedCount,
  stepsCount,
  frameW,
  youtubeEmbedUri,
  videoOk,
  videoUri,
  posterUri,
  handleVideoError,
  handleVideoRetry,
  setVideoOk,
  onContinue,
  guestGate,
  pendingNotice,
  questId,
  questNumericId,
  questTitle,
  cityId,
  cityName,
  cityLat,
  cityLng,
  headerInContentFlow = false,
}: SharedProps & {
  finale: FinaleLike
  /** Игрок закончил маршрут: финал показываем целиком, а не приглашение вернуться к точкам. */
  questFinished: boolean
  /** Прохождение засчитано (#1443): значок, «первопроходец» и счётчик — только здесь. */
  questCompleted: boolean
  completionState?: 'pending' | 'rejected'
  onRetryCompletion?: () => void
  /** Сколько точек не хватает до засчитанного прохождения. */
  stepsMissingForCompletion: number
  /** Прохождение неполное по воле игрока: пропущенная далёкая точка или финиш на месте. */
  finishedEarly: boolean
  /** Ненулевой только когда прохождение завершилось в текущей сессии. */
  completionFinishedAt: number | null
  completedCount: number
  stepsCount: number
  frameW: number
  youtubeEmbedUri?: string
  videoOk: boolean
  videoUri?: string
  posterUri?: string
  handleVideoError: () => void
  handleVideoRetry: () => void
  setVideoOk: React.Dispatch<React.SetStateAction<boolean>>
  onContinue?: () => void
  guestGate?: React.ReactNode
  /** Отложенные точки, которые держат финал: возврат к каждой и «Завершить здесь». */
  pendingNotice?: React.ReactNode
  questId?: string
  questNumericId?: number
  /** Название квеста — для возвратного напоминания через неделю. */
  questTitle: string
  cityId?: string
  cityName?: string
  cityLat?: number
  cityLng?: number
  /** Short layout (#2198): the route row directly precedes the finale in the reading scroll. */
  headerInContentFlow?: boolean
}) {
  const { t } = useTranslation()
  const [completionTimedOut, setCompletionTimedOut] = React.useState(false)
  const [retryAttempt, setRetryAttempt] = React.useState(0)
  const hasGuestGate = Boolean(guestGate)
  React.useEffect(() => {
    setCompletionTimedOut(false)
    if (completionState !== 'pending' || questCompleted || hasGuestGate) return
    // Allow the debounced server save (2s) and normal network round-trip.
    const timer = setTimeout(() => setCompletionTimedOut(true), 10000)
    return () => clearTimeout(timer)
  }, [completionState, questCompleted, questId, hasGuestGate, retryAttempt])
  const retryAllowed = completionState === 'rejected' || completionTimedOut
  const mediaKey = `${questId ?? questNumericId ?? ''}:${videoUri ?? (typeof finale.video === 'string' ? finale.video : finale.video?.uri) ?? ''}:${posterUri ?? (typeof finale.poster === 'string' ? finale.poster : finale.poster?.uri) ?? ''}`
  const mediaVisit = React.useRef({ key: mediaKey, revision: 0 })
  if (mediaVisit.current.key !== mediaKey) {
    mediaVisit.current = { key: mediaKey, revision: mediaVisit.current.revision + 1 }
  }
  const revision = mediaVisit.current.revision
  const [playback, setPlayback] = React.useState({ revision, playing: false })
  const onPlayingChange = React.useCallback((playing: boolean) => {
    if (mediaVisit.current.revision === revision) setPlayback({ revision, playing })
  }, [revision])
  const captionCity = cityName?.trim()
  const hasVideo = Boolean(finale.video)
  const hasPoster = Boolean(finale.poster || posterUri)
  const playing = playback.revision === revision && playback.playing
  const showVideoCaption = !youtubeEmbedUri && (!hasVideo || videoOk) && !playing &&
    (questCompleted || Boolean(captionCity))
  const poster = hasPoster ? (
    <ImageCardMedia
      source={posterUri ? { uri: posterUri } : finale.poster}
      fit="contain"
      blurBackground
      allowCriticalWebBlur
      blurRadius={18}
      style={StyleSheet.absoluteFill as any}
      alt={i18nT('quests:components.quests.questWizardSections.poster_video_kvesta_c8f64bd3')}
      testID="quest-finale-poster"
    />
  ) : null

  return (
    <View {...SCREEN_CONTENT_FIRST_PROPS} style={[styles.completionScreen, headerInContentFlow && styles.completionScreenInContentFlow]} testID="quest-finale-panel">
      {completionState && !questCompleted ? (
        <View style={styles.finaleContent} testID="quest-finale-confirmation">
          {guestGate ?? (
            <>
              <Text style={styles.completionText} accessibilityLiveRegion="polite">
                {completionState === 'rejected'
                  ? i18nT('quests:components.quests.questWizardSections.completionRejected')
                  : completionTimedOut
                    ? i18nT('quests:components.quests.questWizardSections.completionTimeout')
                    : i18nT('quests:components.quests.questWizardSections.completionPending')}
              </Text>
              {(onContinue || (retryAllowed && onRetryCompletion)) && <ButtonGroup align="center">
                {onContinue ? <QuestFinaleContinueButton onContinue={onContinue} variant="outline" size="sm" /> : null}
                {retryAllowed && onRetryCompletion && <Button
                  label={i18nT('quests:components.quests.questWizardSections.retryCompletion')}
                  onPress={() => {
                    setCompletionTimedOut(false)
                    setRetryAttempt(attempt => attempt + 1)
                    onRetryCompletion()
                  }}
                  testID="quest-finale-retry"
                />}
              </ButtonGroup>}
            </>
          )}
        </View>
      ) : questFinished ? (
        <View style={styles.finaleContent}>
          <Text style={styles.completionTitle}>
            {questCompleted
              ? i18nT('quests:components.quests.questWizardSections.kvest_zavershen_6d9d9233')
              : i18nT('quests:components.quests.questWizardSections.partialTitle')}
          </Text>

          {/* #1922 — квест пройден без сети: снапшот лежит в очереди доставки.
              Без пометки финал выглядит как засчитанный, хотя в «Пройденных»
              его ещё нет. */}
          <QuestProgressPendingNotice questId={questId} />

          {/* Квест закончен на месте: далёкие точки остались непройденными —
              счётчик показываем честно, а не подменяем «всё пройдено». Строка
              привязана к решению игрока, а не к «отвечено меньше, чем шагов»:
              шаг могли добавить в квест уже после прохождения (#1431). */}
          {questCompleted && finishedEarly && completedCount < stepsCount && (
            <Text style={[styles.completionText, { opacity: 0.8 }]} testID="quest-finale-partial">
              {translatePlural('quests:components.quests.questWizardSections.finishedEarly', stepsCount, { value1: completedCount })}
            </Text>
          )}

          {/* Пропущено больше, чем политика считает прохождением (#1443): финал и
              прогресс остаются, но игрок должен видеть, что квест НЕ засчитан и
              сколько точек до этого не хватает. */}
          {!questCompleted && (
            <Text style={[styles.completionText, { opacity: 0.8 }]} testID="quest-finale-not-credited">
              {/* Форму числа выбираем через `translatePlural`, а не отдаём i18next:
                  у Hermes на Android нет `Intl.PluralRules`, и плюрал схлопывается
                  в `_other` — «ещё 2 точек» вместо «ещё 2 точки» (#1335). */}
              {translatePlural('quests:components.quests.questWizardSections.partialNotCredited', stepsMissingForCompletion, {
                value1: completedCount,
                value2: stepsCount,
              })}
            </Text>
          )}

          {/* Значок, «первопроходец» и счётчик прохождений — только за засчитанное
              прохождение: на бэкенд в этом случае уходит `completed: true`. */}
          {questCompleted && questId ? (
            <>
              <QuestPioneerBlock questId={questId} questNumericId={questNumericId} />
              {/* В потоке, а не поверх: тост закрывал заголовок и «Первопроходца» (#5270). */}
              <BadgeUnlockToast placement="inline" />
              <QuestFinaleShareAction
                styles={styles}
                questId={questId}
                questNumericId={questNumericId}
                questTitle={questTitle}
                cityId={cityId}
                completedCount={completedCount}
                stepsCount={stepsCount}
                completionFinishedAt={completionFinishedAt}
              />
            </>
          ) : null}

          {(hasVideo || hasPoster) && (
            <View
              style={[styles.videoFrame, { width: '100%', maxWidth: frameW, aspectRatio: 16 / 9 }]}
              testID="quest-finale-media-frame"
            >
              {!hasVideo ? poster : Platform.OS === 'web' && youtubeEmbedUri ? (
                <iframe
                  src={youtubeEmbedUri}
                  width="100%"
                  height="100%"
                  style={{ border: 'none', display: 'block' }}
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  title={i18nT('quests:components.quests.questWizardSections.video_kvesta_5a8205e2')}
                />
              ) : !videoOk ? (
                <>
                  {poster}
                  <View style={styles.videoFallbackOverlay}>
                    <Text style={styles.videoFallbackText}>{i18nT('quests:components.quests.questWizardSections.ne_udalos_vosproizvesti_video_poprobuyte_esc_eaa4ac08')}</Text>
                    <Pressable onPress={() => { onPlayingChange(false); handleVideoRetry() }} style={styles.videoRetryBtn} hitSlop={8}>
                      <Text style={styles.videoRetryText}>{i18nT('quests:components.quests.questWizardSections.povtorit_6c2cf666')}</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <QuestFinaleVideo
                  source={typeof finale.video === 'string' ? { uri: finale.video } : finale.video}
                  posterSource={typeof finale.poster === 'string' ? { uri: finale.poster } : finale.poster}
                  usePoster={!!finale.poster}
                  src={videoUri ?? (typeof finale.video === 'string' ? finale.video : finale.video?.uri)}
                  poster={posterUri}
                  fallback={poster}
                  onWebError={() => {
                    if (mediaVisit.current.revision === revision) handleVideoError()
                  }}
                  onNativeError={() => {
                    if (mediaVisit.current.revision === revision) setVideoOk(false)
                  }}
                  onPlayingChange={onPlayingChange}
                />
              )}
              {showVideoCaption ? (
                <View
                  style={styles.videoCaption}
                  pointerEvents="none"
                  testID="quest-finale-video-caption"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  aria-hidden
                >
                  {questCompleted ? (
                    <Text style={styles.videoCaptionTitle} numberOfLines={2}>
                      {t('questShareStatic:finaleMedia.completedCaption')}
                    </Text>
                  ) : null}
                  {captionCity ? <Text style={styles.videoCaptionCity} numberOfLines={2}>{captionCity}</Text> : null}
                </View>
              ) : null}
            </View>
          )}

          <QuestContentText style={[styles.completionText, styles.finaleStoryText]}>{finale.text}</QuestContentText>

          {/* «Прошли N человек, включая вас» — тоже про засчитанное прохождение:
              при частичном игрока в этот счётчик бэкенд не берёт. */}
          {questCompleted && questId ? (
            <QuestFinaleCompletionLine
              styles={styles}
              questId={questId}
              questNumericId={questNumericId}
            />
          ) : null}

          {questCompleted ? (
            <QuestFinaleFeedback questId={questId} questNumericId={questNumericId} cityId={cityId} />
          ) : null}

          {/* Второе действие (#1484): коллекция города и следующий квест рядом.
              Только за засчитанное прохождение — при недоборе точек следующий
              шаг игрока не «новый квест», а возврат к пропущенным точкам.
              Монтаж здесь ещё не запрос: каталог блок берёт сам, когда
              доходит до экрана (#2010). */}
          {questCompleted && (
            <QuestNextStepSection
              questId={questId}
              questTitle={questTitle}
              cityId={cityId}
              cityName={cityName}
              cityLat={cityLat}
              cityLng={cityLng}
              completionFinishedAt={completionFinishedAt}
            />
          )}

          {/* «Продолжить день» (#4278): игры по квесту, его городу и стране. Тот же гейт,
              что у следующего квеста: за засчитанное прохождение. */}
          {questSlotPlacement({ stepId: null, finaleShown: true, questCompleted }) === 'quest_finale' ? (
            <QuestGamesSlot questId={questId} placement="quest_finale" />
          ) : null}

          {/* Путь назад к пропущенным точкам: порог перестанет быть недобранным,
              как только на них появятся ответы. */}
          {!questCompleted && (
            <QuestFinaleContinueButton
              onContinue={onContinue}
              testID="quest-finale-continue-partial"
            />
          )}
        </View>
      ) : pendingNotice && !guestGate ? (
        <View style={styles.finaleContent}>{pendingNotice}</View>
      ) : (
        <>
          <Text style={[styles.completionText, { opacity: 0.8 }]}>
            {i18nT('quests:components.quests.questWizardSections.chtoby_otkryt_priz_i_video_zavershite_vse_sh_fd0438f8', { value1: completedCount, value2: stepsCount })}</Text>
          {guestGate ?? <QuestFinaleContinueButton onContinue={onContinue} />}
        </>
      )}
    </View>
  )
}

function QuestMapSkeleton({ height = 300 }: { height?: number }) {
  const colors = useThemedColors()
  return (
    <View style={{ height, borderRadius: 16, backgroundColor: colors.backgroundSecondary, overflow: 'hidden' }}>
      <View style={{ flex: 1, opacity: 0.6, backgroundColor: colors.borderLight }} />
    </View>
  )
}
