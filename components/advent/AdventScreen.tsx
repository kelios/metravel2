import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, ScrollView, StyleSheet, Text, View, type ViewInstance } from 'react-native'
import { useIsFocused, useLocalSearchParams } from 'expo-router'

import Button from '@/components/ui/Button'
import { useAdventAdminPreview } from '@/hooks/useAdventAdminPreview'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { asBottomDimension, useViewportScreenBottomInset, useWebScreenBottomBarPublisher } from '@/components/layout/bottomChromeInset'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { ADVENT_MAIN_DOORS, ADVENT_ROUTE } from '@/constants/advent'
import { useAdventCampaign, type AdventDoorView } from '@/hooks/useAdventCampaign'
import { useAdventCampaignQuery, useAdventServerSync } from '@/hooks/useAdventApi'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { useReduceMotion } from '@/hooks/useReduceMotion'
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import { SCREEN_CONTENT_FIRST_PROPS } from '@/utils/screenContentMarker'
import { headingLevel1Props } from '@/utils/webProps'
import { readWebUrlQuery } from '@/utils/webUrlQuery'
import { buildCanonicalUrl } from '@/utils/seo'
import { webTouchScrollStyle } from '@/utils'
import { selectServerCreditedDays } from '@/utils/advent/adventCalendar'
import AdventDockBar from './AdventDockBar'
import { ADVENT_OG_IMAGE_PATH } from './adventOgImage'
import AdventDockContent from './AdventDockContent'
import AdventDoorSheet from './AdventDoorSheet'
import AdventHouseFacade from './AdventHouseFacade'
import AdventStage from './AdventStage'
import AdventTodayBar from './AdventTodayBar'
import { ADVENT_UNWRAP_MS } from './AdventWindowUnwrap'
import { ADVENT_DOCK_MIN_WIDTH, ADVENT_DOCK_WIDTH, ADVENT_SCREEN_LAYOUT } from './adventScreenLayout'
import { isRestorableAdventHistoryDay, replaceAdventHistoryDay } from './adventDoorHistory'
import { doorName, formatDoorDate } from './adventDoorVisuals'
import { adventTaskCreditsOnOpen } from '@/utils/advent/adventGames'
import type { AdventSelfcheckSubmission } from '@/stores/adventProgressStore'

const isWebAdventEntry = () => Platform.OS === 'web' && typeof window !== 'undefined' &&
  /^\/(?:[a-z]{2}\/)?advent\/?$/.test(window.location.pathname)

// Отдельным чанком: тост тянет весь контур значков, а статический импорт
// перекраивал общие чанки сайта (бюджет начальных запросов `/search`).
const BadgeUnlockToast = lazy(() => import('@/components/achievements/BadgeUnlockToast'))

/** Экран `/advent`: дом с 24 дверцами на весь экран, прогресс, бонусы и правила — в док-панели (#2861). */
export default function AdventScreen() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const serverCampaign = useAdventCampaignQuery()
  const isFocused = useIsFocused()
  const campaign = useAdventCampaign({ serverCampaign })
  const { doors, ready, isAuthenticated, openDoor, completeTask } = campaign
  const preview = useAdventAdminPreview(doors, campaign.hydrated, campaign.now)
  const serverCreditedDays = useMemo(() => selectServerCreditedDays(campaign.campaign.doors), [campaign.campaign])
  const sync = useAdventServerSync({
    ownerKey: campaign.ownerKey,
    localProgress: campaign.progress,
    enabled: campaign.hydrated && !preview.active,
    isFocused,
    serverCreditedDays,
  })
  // Серия считается сервером по датам открытия (#2864); до синхронизации — локальная.
  const streak = sync.serverStreak ?? campaign.streak
  const { width } = useBreakpoints()
  const isWide = width >= ADVENT_DOCK_MIN_WIDTH
  // Ширина 0 — статический HTML web до гидратации: там нужны оба узла, лишний прячет critical CSS.
  // После замера панель живёт в одном месте, иначе на телефоне её содержимое (таймер, шеринг)
  // монтировалось бы дважды — в скрытой колонке и в листе.
  const widthKnown = width > 0
  // Экран на всю высоту окна: только док, плашки поверх (#3509, иначе баннер согласия сжимает дом).
  const bottomInset = useViewportScreenBottomInset().bottom
  // Плашки (cookie, «в приложении», сеть) встают над полосой «Подробнее», а не на неё (#4397).
  const dockBarRef = useRef<ViewInstance>(null)
  useWebScreenBottomBarPublisher(dockBarRef, isFocused && !isWide)
  const params = useLocalSearchParams<{ day?: string }>()
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const handledDayParam = useRef<string | null>(null)
  const waitingLockedDay = useRef<{ raw: string; restoreOnly: boolean } | null>(null)
  const [lockedLinkDay, setLockedLinkDay] = useState<number | null>(null)
  const selectDoor = useCallback((day: number | null) => {
    waitingLockedDay.current = null
    setLockedLinkDay(null)
    setSelectedDay(day)
    if (isWebAdventEntry()) {
      const raw = day === null ? null : String(day)
      handledDayParam.current = raw
      replaceAdventHistoryDay(raw)
    }
  }, [])

  // Вступление и правила живут в док-панели (на телефоне — в её листе), не в ⓘ шапки.
  useScreenHeader({ title: i18nT('adventStatic:page.title') })

  const selectedDoor = useMemo(() => doors.find((door) => door.day === selectedDay) ?? null, [doors, selectedDay])

  // Первое открытие окна — «распаковка» на фасаде, лист появляется следом (#3482).
  // Состояние дверцы пишется сразу, задержка только у листа; тапы во время
  // распаковки игнорируются. При «уменьшить движение» лист открывается сразу.
  const reduceMotion = useReduceMotion()
  useInputModality()
  const [unwrappingDay, setUnwrappingDay] = useState<number | null>(null)
  const unwrapTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (unwrapTimer.current) clearTimeout(unwrapTimer.current)
  }, [])
  const revealDoor = useCallback(
    (door: AdventDoorView, select: (day: number) => void) => {
      if (unwrapTimer.current) return
      const onFacade = !door.bonus && door.day <= ADVENT_MAIN_DOORS
      if (reduceMotion || !onFacade || door.state !== 'available') {
        select(door.day)
        return
      }
      setUnwrappingDay(door.day)
      unwrapTimer.current = setTimeout(() => {
        unwrapTimer.current = null
        setUnwrappingDay(null)
        select(door.day)
      }, ADVENT_UNWRAP_MS)
    },
    [reduceMotion],
  )

  const handlePressDoor = useCallback(
    (door: AdventDoorView) => {
      // Тап во время распаковки другого окна игнорируется целиком: без него дверца
      // записалась бы открытой (а подарок-`open` — выполненным), но лист не показался бы.
      if (door.state === 'locked' || !ready || !campaign.hydrated || unwrapTimer.current) return
      if (door.state === 'available') {
        sendAnalyticsEvent('Advent_DoorOpen', { day: door.day, kind: door.kind, guest: !isAuthenticated })
        openDoor(door.day, campaign.now)
        // Дверца-подарок без действия засчитывается самим открытием — только аккаунту.
        // Игра (#3487) засчитывается своим итогом, даже если её запасной `type` — `open`.
        if (adventTaskCreditsOnOpen(door.task) && isAuthenticated) completeTask(door.day, campaign.now)
      }
      revealDoor(door, selectDoor)
    },
    [ready, isAuthenticated, openDoor, completeTask, campaign.now, campaign.hydrated, revealDoor, selectDoor],
  )

  // #4076: day belongs to the current web entry, not a new navigation entry.
  // Pasted/login return URLs still run the existing open flow. Back/Forward
  // only restores the sheet; it does not open or complete the door again.
  useEffect(() => {
    if (preview.active || !ready || !campaign.hydrated || !isFocused) return
    const readDay = () => {
      if (!isWebAdventEntry()) return Platform.OS === 'web' ? null : params.day
      const values = readWebUrlQuery()?.getAll('day')
      return values?.length === 1 ? values[0] : null
    }
    const sync = (restoreOnly: boolean) => {
      const raw = readDay()
      if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
        handledDayParam.current = null
        waitingLockedDay.current = null
        setLockedLinkDay(null)
        if (isWebAdventEntry()) setSelectedDay(null)
        return
      }
      const waiting = waitingLockedDay.current?.raw === raw ? waitingLockedDay.current : null
      if (!restoreOnly && handledDayParam.current === raw && !waiting) return
      handledDayParam.current = raw
      const door = doors.find((item) => item.day === Number(raw))
      const wasSelectedHere = isWebAdventEntry() && isRestorableAdventHistoryDay(raw)
      const restoring = restoreOnly || wasSelectedHere || waiting?.restoreOnly === true
      if (door?.state === 'locked') {
        waitingLockedDay.current = { raw, restoreOnly: restoring }
        setLockedLinkDay(door.day)
        setSelectedDay(null)
        return
      }
      waitingLockedDay.current = null
      setLockedLinkDay(null)
      if (restoring) setSelectedDay(door && (!waiting || door.state === 'opened' || door.state === 'done') ? door.day : null)
      else if (door) handlePressDoor(door)
    }
    const restore = () => {
      if (!isWebAdventEntry()) return
      if (unwrapTimer.current) clearTimeout(unwrapTimer.current)
      unwrapTimer.current = null
      setUnwrappingDay(null)
      sync(true)
    }
    sync(false)
    if (!isWebAdventEntry()) return
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [ready, campaign.hydrated, params.day, doors, handlePressDoor, preview.active, isFocused])

  const handleCompleteTask = useCallback(
    (day: number, selfcheck?: AdventSelfcheckSubmission) => {
      completeTask(day, campaign.now, selfcheck)
    },
    [completeTask, campaign.now],
  )

  const disabled = !ready || !campaign.hydrated
  const lockedLinkDoor = !preview.active && !disabled ? doors.find(door => door.day === lockedLinkDay && door.state === 'locked') : undefined
  const pressDoor = preview.active ? (door: AdventDoorView) => revealDoor(door, preview.selectDay) : handlePressDoor
  const closeSheet = () => {
    if (preview.active) preview.selectDay(null)
    else selectDoor(null)
    releasePointerFocus()
  }
  const renderDockContent = (onPressDoor: (door: AdventDoorView) => void) => (
    <AdventDockContent
      campaign={preview.active ? { ...campaign, doors: preview.doors } : campaign}
      streak={streak}
      syncState={sync.state}
      preview={preview.active}
      disabled={disabled}
      onPressDoor={onPressDoor}
    />
  )

  return (
    <View
      style={[styles.root, { paddingBottom: asBottomDimension(bottomInset) }]}
      {...SCREEN_CONTENT_FIRST_PROPS}
      {...(Platform.OS === 'web' && isFocused ? { role: 'main' as const, nativeID: 'route-main-content', tabIndex: -1 as const } : {})}
    >
      <InstantSEO
        headKey="advent"
        title={i18nT('seoStatic:root.advent.title')}
        description={i18nT('seoStatic:root.advent.description')}
        canonical={buildCanonicalUrl(ADVENT_ROUTE)}
        image={ADVENT_OG_IMAGE_PATH}
        imageWidth={1200}
        imageHeight={630}
      />
      {preview.allowed ? (
        <View style={styles.previewControls}>
          <Button
            label={t(preview.active ? 'adventStatic:preview.exit' : 'adventStatic:preview.enter')}
            onPress={() => {
              // Отложенный лист распаковки принадлежит прежнему режиму — отменяем.
              if (unwrapTimer.current) clearTimeout(unwrapTimer.current)
              unwrapTimer.current = null
              setUnwrappingDay(null)
              setSelectedDay(null)
              preview.toggle()
            }}
            variant="outline"
            testID="advent-preview-toggle"
          />
          {preview.active ? <Text style={styles.previewDescription}>{t('adventStatic:preview.description')}</Text> : null}
        </View>
      ) : null}
      {lockedLinkDoor ? (
        <View style={styles.lockedNotice} testID="advent-future-link">
          <Text style={styles.previewDescription} accessibilityLiveRegion="polite">
            {i18nT('adventStatic:sheet.futureLink', { door: doorName(lockedLinkDoor), date: formatDoorDate(lockedLinkDoor.date) })}
          </Text>
          {campaign.todayDoor && campaign.todayDoor.state !== 'locked' ? (
            <Button label={i18nT('adventStatic:sheet.futureLinkToday')} variant="outline" size="sm"
              testID="advent-future-today" onPress={() => handlePressDoor(campaign.todayDoor!)} />
          ) : null}
        </View>
      ) : null}
      <View
        style={[styles.body, breakpointStyle(ADVENT_SCREEN_LAYOUT, 'body', isWide)]}
        testID="advent-screen"
        {...breakpointLayoutProps(ADVENT_SCREEN_LAYOUT, 'body')}
      >
        {/* Узкий экран: дверца дня перед домом; широкий — в колонке панели (до гидратации прячет critical CSS). */}
        {isWide ? null : (
          <View
            style={breakpointStyle(ADVENT_SCREEN_LAYOUT, 'todayBar', isWide)}
            {...breakpointLayoutProps(ADVENT_SCREEN_LAYOUT, 'todayBar', Platform.OS === 'web' && campaign.hydrated
              ? { dataSet: { adventCalendarReady: 'true' } }
              : null)}
          >
            <AdventTodayBar todayDoor={campaign.todayDoor} disabled={disabled} onPressDoor={pressDoor} />
          </View>
        )}
        <AdventStage isWide={isWide}>
          <AdventHouseFacade
            doors={preview.doors}
            todayDay={campaign.todayDoor?.day}
            todayIso={campaign.hydrated && !preview.active ? campaign.today : null}
            disabled={disabled}
            unwrappingDay={unwrappingDay}
            onPressDoor={pressDoor}
          />
        </AdventStage>
        {isWide || !widthKnown ? (
          <View
            style={[styles.dock, breakpointStyle(ADVENT_SCREEN_LAYOUT, 'dock', isWide)]}
            testID="advent-dock"
            {...breakpointLayoutProps(ADVENT_SCREEN_LAYOUT, 'dock')}
          >
            <ScrollView style={webTouchScrollStyle} contentContainerStyle={styles.dockScroll}>
              {/* На телефоне h1 — заголовок шапки; на desktop шапка без заголовка, h1 — здесь. */}
              <Text style={styles.dockTitle} {...(isWide ? headingLevel1Props() : null)}>
                {i18nT('adventStatic:page.title')}
              </Text>
              {renderDockContent(pressDoor)}
            </ScrollView>
          </View>
        ) : null}
        {/* Широкий экран после гидратации — только колонка; до неё полосу прячет critical CSS. */}
        {isWide ? null : (
          <View ref={dockBarRef} style={breakpointStyle(ADVENT_SCREEN_LAYOUT, 'dockBar', isWide)} {...breakpointLayoutProps(ADVENT_SCREEN_LAYOUT, 'dockBar')}>
            <AdventDockBar
              openedCount={campaign.openedCount}
              nextDoor={campaign.nextDoor}
              now={campaign.now}
              hydrated={campaign.hydrated}
              streak={streak}
              renderContent={(runAfterClose) => renderDockContent((door) => runAfterClose(() => pressDoor(door)))}
            />
          </View>
        )}
      </View>
      {isFocused && (
        <AdventDoorSheet
          key={`${campaign.ownerKey}:${preview.active}`}
          door={preview.active ? preview.selectedDoor : selectedDoor}
          ownerKey={campaign.ownerKey}
          selfcheckAnswers={preview.active ? undefined : campaign.progress.selfcheckAnswers}
          preview={preview.active}
          isAuthenticated={isAuthenticated}
          creditedDays={preview.active ? undefined : sync.creditedDays}
          campaignYear={campaign.campaign.year}
          nextDoor={campaign.nextDoor}
          todayIso={campaign.hydrated ? campaign.today : null}
          doors={campaign.doors}
          now={campaign.now}
          onClose={closeSheet}
          onCompleteTask={preview.active ? preview.completeTask : handleCompleteTask}
        />
      )}
      {/* Значки адвента выдаёт сервер после синхронизации (#2864) — тост как в квестах. */}
      {isAuthenticated && !preview.active ? (
        <Suspense fallback={null}>
          <BadgeUnlockToast enabled />
        </Suspense>
      ) : null}
    </View>
  )
}

/**
 * Web: после закрытия листа браузер возвращает фокус окну дома и рисует вокруг
 * него рамку `:focus-visible`, даже если лист открыли мышью или пальцем (#3482).
 * Рамка нужна только клавиатуре: после указателя фокус снимаем.
 */
let lastInputWasKeyboard = false
const markKeyboard = () => { lastInputWasKeyboard = true }
const markPointer = () => { lastInputWasKeyboard = false }
function useInputModality() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    document.addEventListener('keydown', markKeyboard, true)
    document.addEventListener('pointerdown', markPointer, true)
    return () => {
      document.removeEventListener('keydown', markKeyboard, true)
      document.removeEventListener('pointerdown', markPointer, true)
    }
  }, [])
}
const FOCUS_RESTORE_DELAY_MS = 60
function releasePointerFocus() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || lastInputWasKeyboard) return
  setTimeout(() => {
    const active = document.activeElement as HTMLElement | null
    if (active?.closest?.('[data-testid="advent-screen"]')) active.blur()
  }, FOCUS_RESTORE_DELAY_MS)
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    previewControls: {
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.sm,
    },
    lockedNotice: { alignItems: 'center', padding: DESIGN_TOKENS.spacing.xs, gap: DESIGN_TOKENS.spacing.xs, backgroundColor: colors.primarySoft },
    previewDescription: { color: colors.textSecondary, textAlign: 'center' },
    body: { flex: 1, minHeight: 0 },
    dock: {
      width: ADVENT_DOCK_WIDTH,
      flexShrink: 0,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
      backgroundColor: colors.surface,
    },
    dockScroll: { padding: DESIGN_TOKENS.spacing.md, paddingBottom: DESIGN_TOKENS.spacing.xl, gap: DESIGN_TOKENS.spacing.md },
    dockTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text },
  })
