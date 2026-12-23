import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  View,
  Text,
  Platform,
  ScrollView,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'

import { useAuth } from '@/context/AuthContext'
import {
  parseTravelStatusDateParts,
  useTravelStatus,
  setTravelStatus,
  removeTravelStatus,
  loadTravelStatus,
  type TravelStatus,
} from '@/stores/travelStatusStore'
import EmptyState from '@/components/ui/EmptyState'
import ProfileCollectionHeader, {
  type ProfileCollectionBreadcrumb,
} from '@/components/profile/ProfileCollectionHeader'
import MiniCalendar from '@/components/calendar/MiniCalendar'
import PlannedCalendarExport from '@/components/screens/calendar/PlannedCalendarExport'
import { useThemedColors } from '@/hooks/useTheme'
import { buildExplicitLoginHref } from '@/utils/authNavigation'
import { confirmAction } from '@/utils/confirmAction'
import { webTouchScrollStyle } from '@/utils'
import { buildCanonicalUrl } from '@/utils/seo'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { getDateFieldForTravelStatus } from '@/utils/travelStatusCalendarDisplay'
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { showToast } from '@/utils/toast'

import { createCalendarStyles } from '@/components/screens/calendar/calendarScreen.styles'
import {
  type CalendarEntry,
  type CalendarUrlState,
  type DateEditorState,
  DEFAULT_BUCKETS,
  EMPTY_STATE,
  TAB_HINTS,
  buildCalendarEntriesWithDates,
  buildCalendarUrlParams,
  formatCalendarFilterDate,
  getCalendarDate,
  getEntryKey,
  groupEntriesByStatus,
  isSelectedCalendarDate,
  parseCalendarUrlState,
  resolveCalendarFocusDate,
  sortCalendarEntries,
} from '@/components/screens/calendar/calendarScreen.helpers'
import {
  CalendarSkeleton,
  CalendarTabs,
  CalendarTravelCard,
  DateEditorModal,
  SelectedDateFilter,
} from '@/components/screens/calendar/calendarScreen.parts'
import { translate as i18nT } from '@/i18n'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'


// #2740: единый источник SEO маршрута — экран и generateMetadata() в app/(tabs)/calendar.tsx
export const CALENDAR_SEO = {
  titleKey: 'calendar:app.tabs.calendar.moy_kalendar_metravel_1d39e960',
  descriptionKey: 'calendar:app.tabs.calendar.moi_plany_i_puteshestviya_a3cff280',
  path: '/calendar',
} as const

// #1556/#2127: один вопрос на обе платформы — `confirmAction` (web `ConfirmDialog`,
// native системный Alert); текст — полный, с пояснением, что маршрут остаётся.
async function confirmRemoveFromCalendar(title: string, onConfirm: () => void) {
  const cleanTitle = title?.trim() || i18nT('calendarStatic:removeFallbackTravel')
  const confirmed = await confirmAction({
    title: i18nT('calendar:app.tabs.calendar.ubrat_iz_kalendarya_171623ca'),
    message: i18nT('calendar:app.tabs.calendar.value1_ischeznet_iz_kalendarya_sam_marshrut__79185a97', { value1: cleanTitle }),
    confirmText: i18nT('calendar:app.tabs.calendar.ubrat_77b9552b'),
    cancelText: i18nT('common:action.cancel'),
  })
  if (confirmed) onConfirm()
}

const CALENDAR_BREADCRUMBS: ProfileCollectionBreadcrumb[] = [
  { get label() { return i18nT('calendarStatic:app.tabs.calendar.glavnaya_1fc899e5') }, path: '/', icon: 'home' },
  { get label() { return i18nT('calendarStatic:app.tabs.calendar.profil_b32c82d5') }, path: '/profile' },
  { get label() { return i18nT('calendarStatic:app.tabs.calendar.moy_kalendar_f9da1dd3') }, path: '/calendar' },
]

export default function CalendarScreen() {
  const router = useRouter()
  const searchParams = useLocalSearchParams<{ status?: string; month?: string; date?: string }>()
  // #4100: раздел, месяц и день — в query адреса (F5, «Назад», ссылка). На web
  // до гидратации экран видит чистый вход, как статический HTML (RULES.md,
  // «Web loading and hydration policy»); native получает параметры сразу.
  const hydrationReady = useHydrationReady()
  const urlState = useMemo(
    () => parseCalendarUrlState(hydrationReady ? searchParams : undefined),
    [hydrationReady, searchParams]
  )
  const colors = useThemedColors()
  const { width } = useWindowDimensions()
  const { isAuthenticated, authReady, userId } = useAuth()
  const entries = useTravelStatus()

  const activeTab: TravelStatus = urlState.status ?? 'planned'
  const selectedDate = urlState.date
  const [hasLoadedLocalStatus, setHasLoadedLocalStatus] = useState(false)
  const [dateEditor, setDateEditor] = useState<DateEditorState>(null)

  const isWideLayout = Platform.OS === 'web' && width >= 900
  const styles = useMemo(() => createCalendarStyles(colors, isWideLayout), [colors, isWideLayout])
  const canonical = useMemo(() => buildCanonicalUrl(CALENDAR_SEO.path), [])
  const seoBlock = useMemo(() => (
    <InstantSEO
      headKey="calendar"
      title={i18nT(CALENDAR_SEO.titleKey)}
      description={i18nT(CALENDAR_SEO.descriptionKey)}
      canonical={canonical}
      robots="noindex, nofollow"
    />
  ), [canonical])

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      setHasLoadedLocalStatus(true)
      return
    }

    let isMounted = true
    setHasLoadedLocalStatus(false)
    loadTravelStatus(userId).finally(() => {
      if (isMounted) setHasLoadedLocalStatus(true)
    })

    return () => {
      isMounted = false
    }
  }, [authReady, isAuthenticated, userId])

  const statusEntries = useMemo(() => groupEntriesByStatus(entries), [entries])

  const activeEntries = statusEntries[activeTab] ?? DEFAULT_BUCKETS[activeTab]
  const visibleEntries = useMemo(
    () => sortCalendarEntries(
      activeEntries.filter((entry) => isSelectedCalendarDate(entry, selectedDate)),
      activeTab
    ),
    [activeEntries, activeTab, selectedDate]
  )
  const entriesFocusDate = useMemo(
    () => sortCalendarEntries(activeEntries, activeTab)
      .map(getCalendarDate)
      .find((date): date is string => Boolean(date)) ?? null,
    [activeEntries, activeTab]
  )
  const calendarFocusDate = resolveCalendarFocusDate(urlState, entriesFocusDate)
  const calendarEntries = useMemo(() => buildCalendarEntriesWithDates(activeEntries), [activeEntries])

  const tabCounts = useMemo<Record<TravelStatus, number>>(() => ({
    visited: statusEntries.visited.length,
    planned: statusEntries.planned.length,
    wishlist: statusEntries.wishlist.length,
  }), [statusEntries])

  const badgeColors = useMemo<Record<TravelStatus, string>>(() => ({
    visited: colors.success,
    planned: colors.warning,
    wishlist: colors.warning,
  }), [colors.success, colors.warning])

  const activeAccentColor = badgeColors[activeTab]
  const activeAccentSoftColor = activeTab === 'planned' ? colors.warningLight : colors.primaryLight

  const handleBackToProfile = useCallback(() => {
    router.replace('/profile')
    return true
  }, [router])

  // #2099: на телефоне заголовок и «←» рисует строка HeaderContextBar; на desktop
  // ProfileCollectionHeader остаётся прежней шапкой с крошками.
  useScreenHeader({ title: i18nT('calendar:app.tabs.calendar.moy_kalendar_f9da1dd3') })

  const handleBreadcrumbPress = useCallback((path: string) => {
    router.push(path as any)
  }, [router])

  const commitUrlState = useCallback((next: CalendarUrlState) => {
    router.setParams(buildCalendarUrlParams(next))
  }, [router])

  // Смена раздела сбрасывает месяц и день: сетка снова встаёт на записи раздела.
  const handleChangeTab = useCallback((tab: TravelStatus) => {
    commitUrlState({ status: tab, month: null, date: null })
  }, [commitUrlState])

  const handleDayPress = useCallback((date: string) => {
    commitUrlState({ ...urlState, date: urlState.date === date ? null : date })
  }, [commitUrlState, urlState])

  const handleMonthChange = useCallback((month: string) => {
    commitUrlState({ ...urlState, month })
  }, [commitUrlState, urlState])

  const handleClearSelectedDate = useCallback(() => {
    commitUrlState({ ...urlState, date: null })
  }, [commitUrlState, urlState])

  const handleOpenTravel = useCallback((url: string) => {
    router.push(url as any)
  }, [router])

  const handleOpenDateEditor = useCallback((item: CalendarEntry, event?: GestureResponderEvent) => {
    if (Platform.OS === 'web') {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      const nativeEvent = event?.nativeEvent as { stopPropagation?: () => void } | undefined
      nativeEvent?.stopPropagation?.()
    }

    setDateEditor({
      item,
      status: item.status,
      value: getCalendarDate(item) ?? '',
      error: '',
    })
  }, [])

  const handleCloseDateEditor = useCallback(() => {
    setDateEditor(null)
  }, [])

  const handleDateInputChange = useCallback((value: string) => {
    setDateEditor((current) => current ? { ...current, value, error: '' } : current)
  }, [])

  const handleStatusInputChange = useCallback((status: TravelStatus) => {
    setDateEditor((current) => current ? { ...current, status, error: '' } : current)
  }, [])

  const saveItemStatus = useCallback(async (item: CalendarEntry, status: TravelStatus, value: string | null) => {
    const dateField = getDateFieldForTravelStatus(status)

    await setTravelStatus(
      {
        id: item.id,
        type: 'travel',
        title: item.title,
        url: item.url,
        imageUrl: item.imageUrl,
        country: item.country,
        city: item.city,
        travelYear: item.travelYear,
        travelMonth: item.travelMonth,
        travelMonthName: item.travelMonthName,
        isAuthoredTravel: item.isAuthoredTravel,
        status,
        ...(value ? { [dateField]: value } : {}),
      },
      userId
    )
  }, [userId])

  const handleSaveDate = useCallback(async () => {
    if (!dateEditor) return

    if (dateEditor.status === 'planned' && !dateEditor.value) {
      setDateEditor({ ...dateEditor, error: i18nT('calendar:app.tabs.calendar.ukazhite_datu_69ef3cd1') })
      return
    }

    if (dateEditor.status === 'wishlist') {
      await saveItemStatus(dateEditor.item, dateEditor.status, null)
      handleCloseDateEditor()
      return
    }

    if (dateEditor.value && !parseTravelStatusDateParts(dateEditor.value)) {
      setDateEditor({ ...dateEditor, error: i18nT('calendar:app.tabs.calendar.vvedite_datu_v_formate_gggg_mm_dd_6183452e') })
      return
    }

    await saveItemStatus(dateEditor.item, dateEditor.status, dateEditor.value || null)
    handleCloseDateEditor()
  }, [dateEditor, handleCloseDateEditor, saveItemStatus])

  const handleClearDate = useCallback(async () => {
    if (!dateEditor) return
    await saveItemStatus(dateEditor.item, dateEditor.status, null)
    handleCloseDateEditor()
  }, [dateEditor, handleCloseDateEditor, saveItemStatus])

  const removeCalendarEntry = useCallback(async (item: CalendarEntry): Promise<boolean> => {
    try {
      if (item.isAuthoredTravel) {
        // Авторский маршрут всегда остаётся в календаре. Явный/derived статус
        // «Планирую» или «Хочу» снимаем переводом в базовый «Был».
        await saveItemStatus(item, 'visited', null)
      } else {
        await removeTravelStatus(item.id, userId)
      }

      if (item.status === 'planned') {
        await showToast({
          type: 'info',
          text1: i18nT('travel:components.travel.TravelStatusButton.udaleno_iz_plana_91e9ba44'),
          position: 'bottom',
          visibilityTime: 2000,
        })
      } else if (item.status === 'wishlist') {
        await showToast({
          type: 'info',
          text1: i18nT('travel:components.travel.details.TravelStickyActions.udaleno_iz_hochu_poehat_e7b482b5'),
          position: 'bottom',
          visibilityTime: 2000,
        })
      }
      return true
    } catch {
      await showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.TravelStatusButton.oshibka_1066f04c'),
        text2: i18nT('travel:components.travel.TravelStatusButton.ne_udalos_sohranit_status_4cf7d143'),
        position: 'bottom',
      })
      return false
    }
  }, [saveItemStatus, userId])

  const handleRemoveFromCalendar = useCallback(() => {
    if (!dateEditor) return
    const item = dateEditor.item
    const remove = async () => {
      if (await removeCalendarEntry(item)) handleCloseDateEditor()
    }

    if (item.isAuthoredTravel) {
      void remove()
      return
    }
    void confirmRemoveFromCalendar(item.title, () => void remove())
  }, [dateEditor, handleCloseDateEditor, removeCalendarEntry])

  const handleRemoveEntry = useCallback((item: CalendarEntry, event?: GestureResponderEvent) => {
    if (Platform.OS === 'web') {
      event?.preventDefault?.()
      event?.stopPropagation?.()
      const nativeEvent = event?.nativeEvent as { stopPropagation?: () => void } | undefined
      nativeEvent?.stopPropagation?.()
    }
    if (item.isAuthoredTravel) {
      void removeCalendarEntry(item)
      return
    }
    void confirmRemoveFromCalendar(item.title, () => void removeCalendarEntry(item))
  }, [removeCalendarEntry])

  // Android: при открытом редакторе даты Back сначала закрывает его; иначе
  // возвращает на предыдущий экран (Профиль), а не сбрасывает Tab-навигатор.
  useAndroidBackHandler(
    useCallback(() => {
      if (dateEditor) {
        handleCloseDateEditor()
        return true
      }
      return false
    }, [dateEditor, handleCloseDateEditor]),
    { resolveBack: handleBackToProfile }
  )

  const handleLogin = useCallback(() => {
    // #2898: кнопка «Войти» — именно вход, без перенаправления на регистрацию.
    router.push(buildExplicitLoginHref({ redirect: '/calendar', intent: 'calendar' }) as any)
  }, [router])

  const handleSearch = useCallback(() => {
    router.push('/search')
  }, [router])

  if (!authReady) {
    return (
      <CalendarSkeleton
        styles={styles}
        seoBlock={seoBlock}
        onBackPress={handleBackToProfile}
      />
    )
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        {seoBlock}
        <ProfileCollectionHeader
          title={i18nT('calendar:app.tabs.calendar.moy_kalendar_f9da1dd3')}
          onBackPress={handleBackToProfile}
          dense
        />
        <EmptyState
          density="full"
          icon="calendar"
          title={i18nT('calendar:app.tabs.calendar.voydite_v_akkaunt_0eab41f5')}
          description={i18nT('calendar:app.tabs.calendar.voydite_chtoby_planirovat_puteshestviya_i_ve_f13cf76a')}
          action={{ label: i18nT('calendar:app.tabs.calendar.voyti_804d3851'), onPress: handleLogin }}
        />
      </SafeAreaView>
    )
  }

  if (!hasLoadedLocalStatus) {
    return (
      <CalendarSkeleton
        styles={styles}
        seoBlock={seoBlock}
        onBackPress={handleBackToProfile}
        breadcrumbs={CALENDAR_BREADCRUMBS}
        onBreadcrumbPress={handleBreadcrumbPress}
      />
    )
  }

  const emptyConfig = EMPTY_STATE[activeTab]
  // Список пуст из-за фильтра по дню (записи в разделе есть, но не на эту дату) —
  // показываем контекстную подсказку + сброс фильтра, а не «данных нет вовсе».
  const isDateFilteredEmpty = selectedDate != null && activeEntries.length > 0

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
      {seoBlock}
      <ProfileCollectionHeader
        title={i18nT('calendar:app.tabs.calendar.moy_kalendar_f9da1dd3')}
        onBackPress={handleBackToProfile}
        breadcrumbs={CALENDAR_BREADCRUMBS}
        onBreadcrumbPress={handleBreadcrumbPress}
        dense
      />
      <CalendarTabs
        activeTab={activeTab}
        counts={tabCounts}
        colors={colors}
        badgeColors={badgeColors}
        styles={styles}
        onChange={handleChangeTab}
      />

      <ScrollView style={webTouchScrollStyle} showsVerticalScrollIndicator={false}>
        <View style={styles.contentLayout}>
          <View style={styles.calendarPane}>
            <View style={styles.hint}>
              <Feather name="info" size={14} color={colors.textMuted} />
              <Text style={styles.hintText}>{TAB_HINTS[activeTab]}</Text>
            </View>
            <MiniCalendar
              entries={calendarEntries}
              keyboardNavigation
              showTodayAction
              onDayPress={handleDayPress}
              onMonthChange={handleMonthChange}
              selectedDate={selectedDate}
              focusDate={calendarFocusDate}
              accentColor={activeAccentColor}
              accentSoftColor={activeAccentSoftColor}
            />
            <SelectedDateFilter
              selectedDate={selectedDate}
              accentColor={activeAccentColor}
              accentSoftColor={activeAccentSoftColor}
              styles={styles}
              onClear={handleClearSelectedDate}
            />
          </View>

          <View style={[styles.listContent, styles.listPane]}>
            {activeTab === 'planned' && userId ? <PlannedCalendarExport
              key={`${userId}:${selectedDate ?? ''}`} owner={userId} entries={visibleEntries} /> : null}
            {visibleEntries.length === 0 ? (
              isDateFilteredEmpty ? (
                <EmptyState
                  density="compact"
                  icon="calendar"
                  title={i18nT('calendar:app.tabs.calendar.v_etot_den_poezdok_net_b39357eb')}
                  description={i18nT('calendar:app.tabs.calendar.za_value1_zapisey_net_vsego_v_razdele_value2_1a757718', { value1: formatCalendarFilterDate(selectedDate!), value2: activeEntries.length })}
                  variant="empty"
                  action={{ label: i18nT('calendar:app.tabs.calendar.pokazat_vse_302c971f'), onPress: handleClearSelectedDate }}
                />
              ) : (
                <EmptyState
                  density="compact"
                  icon={emptyConfig.icon}
                  title={emptyConfig.title}
                  description={emptyConfig.description}
                  variant="empty"
                  action={{ label: emptyConfig.actionLabel, onPress: handleSearch }}
                />
              )
            ) : (
              <View style={styles.cardsGrid}>
                {visibleEntries.map((entry) => (
                  <CalendarTravelCard
                    key={getEntryKey(entry)}
                    entry={entry}
                    colors={colors}
                    badgeColors={badgeColors}
                    styles={styles}
                    onOpen={handleOpenTravel}
                    onEditDate={handleOpenDateEditor}
                    onRemove={handleRemoveEntry}
                  />
                ))}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      <DateEditorModal
        editor={dateEditor}
        colors={colors}
        badgeColors={badgeColors}
        styles={styles}
        onChange={handleDateInputChange}
        onStatusChange={handleStatusInputChange}
        onClose={handleCloseDateEditor}
        onClear={handleClearDate}
        onRemove={handleRemoveFromCalendar}
        onSave={handleSaveDate}
      />
    </SafeAreaView>
  )
}
