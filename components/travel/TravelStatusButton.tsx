import React, { useCallback, useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Modal,
  ScrollView,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useAuth } from '@/context/AuthContext'
import { parseTravelStatusDateParts, useTravelStatus, setTravelStatus, removeTravelStatus, type TravelStatus } from '@/stores/travelStatusStore'
import MiniCalendar from '@/components/calendar/MiniCalendar'
import BottomSheet from '@/components/ui/BottomSheet'
import { useRequireAuth } from '@/hooks/useRequireAuth'
import { useThemedColors } from '@/hooks/useTheme'
import { useBreakpoints } from '@/hooks/useResponsive'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { globalFocusStyles } from '@/styles/globalFocus'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'
import { webTitleRef } from '@/utils/webProps'
import { saveGuestPlanIntent } from '@/utils/guestPlanIntent'

/** Видимая высота чипа `size="sm"` — как у соседних чипов ряда действий статьи. */
export const SM_CHIP_HEIGHT = 36
/** Нажимаемая высота того же чипа: минимум тач-таргета проекта (`guard:touch-targets`). */
export const SM_TOUCH_TARGET_HEIGHT = 44


const STATUS_OPTIONS: Array<{
  key: TravelStatus
  label: string
  icon: React.ComponentProps<typeof Feather>['name']
  hint: string
}> = [
  {
    key: 'visited',
    get label() { return i18nT('travel:components.travel.TravelStatusButton.option.visited.label') },
    icon: 'check-circle',
    get hint() { return i18nT('travel:components.travel.TravelStatusButton.option.visited.hint') },
  },
  {
    key: 'planned',
    get label() { return i18nT('travel:components.travel.TravelStatusButton.option.planned.label') },
    icon: 'calendar',
    get hint() { return i18nT('travel:components.travel.TravelStatusButton.option.planned.hint') },
  },
  {
    key: 'wishlist',
    get label() { return i18nT('travel:components.travel.TravelStatusButton.option.wishlist.label') },
    icon: 'bookmark',
    get hint() { return i18nT('travel:components.travel.TravelStatusButton.option.wishlist.hint') },
  },
]

type Props = {
  travelId: string | number
  travelTitle: string
  travelUrl: string
  travelImageUrl?: string
  travelCountry?: string
  travelCity?: string
  travelYear?: string
  travelMonth?: string | string[]
  travelMonthName?: string
  /** Компактный режим: иконка + короткий видимый статус, стиль как у FavoriteButton variant="overlay" */
  compact?: boolean
  idleLabel?: string
  /**
   * Compact: доступное имя и подсказка, пока статус не выбран. Вызывающий называет,
   * ЧТО попадёт в план, когда это не очевидно из места кнопки (#3648: карточка
   * места сохраняет маршрут из связанной статьи, а не саму точку).
   */
  idleAccessibilityLabel?: string
  nameInWebAccessibility?: boolean
  /**
   * Полный (не compact) режим: `md` — 44 px, `sm` — 36 px чип в тоне соседних
   * чипов ряда действий статьи (desktop). У `sm` нажимается прозрачная рамка
   * 44 px вокруг чипа (#3192): `hitSlop` тач-таргет не добирает.
   */
  size?: 'md' | 'sm'
  style?: StyleProp<ViewStyle>
  /** Нажатие на кнопку — до входа и до выбора статуса: вызывающий учитывает действие (#3295, аналитика). */
  onActivate?: () => void
}

/** Валидация ISO-даты YYYY-MM-DD */
const isValidDate = (val: string) => {
  return parseTravelStatusDateParts(val) !== null
}

/**
 * Дата поездки для показа (кнопка, лист, тост) — по активной локали (#2230).
 * Календарный день собирается из частей как локальная дата: `new Date('2026-10-21')`
 * — это полночь UTC, и к западу от Гринвича она показала бы 20-е.
 */
const formatPlannedDate = (value: string): string => {
  const parts = parseTravelStatusDateParts(value)
  if (!parts) return value
  return formatDate(new Date(parts.year, parts.month - 1, parts.day), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

const stopWebCardEvent = (e?: any) => {
  if (Platform.OS !== 'web') return
  e?.preventDefault?.()
  e?.stopPropagation?.()
  e?.nativeEvent?.stopPropagation?.()
  e?.nativeEvent?.stopImmediatePropagation?.()
}

const stopWebCardPropagation = (e?: any) => {
  if (Platform.OS !== 'web') return
  e?.stopPropagation?.()
  e?.nativeEvent?.stopPropagation?.()
  e?.nativeEvent?.stopImmediatePropagation?.()
}

export default function TravelStatusButton({
  travelId,
  travelTitle,
  travelUrl,
  travelImageUrl,
  travelCountry,
  travelCity,
  travelYear,
  travelMonth,
  travelMonthName,
  compact = false,
  idleLabel,
  idleAccessibilityLabel,
  nameInWebAccessibility = false,
  size = 'md',
  style,
  onActivate,
}: Props) {
  const colors = useThemedColors()
  const isWeb = Platform.OS === 'web'
  const { isMobile } = useBreakpoints()
  const { isAuthenticated, userId } = useAuth((auth) => ({
    isAuthenticated: auth.isAuthenticated,
    userId: auth.userId,
  }))
  const { requireAuth, authReady } = useRequireAuth({ intent: 'calendar', subject: travelTitle })

  const travelStatusEntries = useTravelStatus()
  const current = travelStatusEntries.find((e) => String(e.id) === String(travelId))

  const [modalOpen, setModalOpen] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [datePicking, setDatePicking] = useState(false)
  const [dateInput, setDateInput] = useState('')
  const [dateError, setDateError] = useState('')
  const { run } = useActionFeedback()

  const handleMainPress = useCallback((e?: any) => {
    stopWebCardEvent(e)
    onActivate?.()
    if (!isAuthenticated) {
      // #2898: намерение «в план» переживает вход — после него маршрут
      // добавится в план автоматически (useGuestPlanIntentCompletion). Пока
      // сессия восстанавливается, это может быть не гость: тогда не сохраняем.
      if (authReady) {
        void saveGuestPlanIntent({
          id: String(travelId),
          title: travelTitle ?? '',
          url: travelUrl,
          imageUrl: travelImageUrl,
          country: travelCountry,
          city: travelCity,
          travelYear,
          travelMonth,
          travelMonthName,
        })
      }
      requireAuth()
      return
    }
    setDatePicking(false)
    setDateInput(current?.plannedDate ?? '')
    setDateError('')
    setModalOpen(true)
  }, [isAuthenticated, authReady, requireAuth, current?.plannedDate, travelId, travelTitle, travelUrl, travelImageUrl, travelCountry, travelCity, travelYear, travelMonth, travelMonthName, onActivate])

  const handleSelectStatus = useCallback(async (status: TravelStatus) => {
    if (status === 'planned') {
      setDateInput(current?.plannedDate ?? '')
      setDateError('')
      setDatePicking(true)
      return
    }
    setModalOpen(false)
    setDatePicking(false)
    const label = STATUS_OPTIONS.find((o) => o.key === status)?.label ?? status
    await run({
      key: 'travel-status',
      commit: () => setTravelStatus(
        {
          id: travelId,
          type: 'travel',
          title: travelTitle,
          url: travelUrl,
          imageUrl: travelImageUrl,
          country: travelCountry,
          city: travelCity,
          travelYear,
          travelMonth,
          travelMonthName,
          status,
        },
        userId
      ),
      success: { message: label },
      error: {
        message: i18nT('travel:components.travel.TravelStatusButton.oshibka_1066f04c'),
        description: i18nT('travel:components.travel.TravelStatusButton.ne_udalos_sohranit_status_4cf7d143'),
      },
    })
  }, [travelId, travelTitle, travelUrl, travelImageUrl, travelCountry, travelCity, travelYear, travelMonth, travelMonthName, userId, current?.plannedDate, run])

  const handleCalendarDateSelect = useCallback((value: string) => {
    setDateInput(value)
    setDateError('')
  }, [])

  const handleConfirmDate = useCallback(async () => {
    if (!dateInput) {
      setDateError(i18nT('travel:components.travel.TravelStatusButton.ukazhite_datu_da202fa5'))
      return
    }
    if (!isValidDate(dateInput)) {
      setDateError(i18nT('travel:components.travel.TravelStatusButton.vvedite_datu_v_formate_gggg_mm_dd_37344e46'))
      return
    }
    setModalOpen(false)
    setDatePicking(false)
    await run({
      key: 'travel-status',
      commit: () => setTravelStatus(
        {
          id: travelId,
          type: 'travel',
          title: travelTitle,
          url: travelUrl,
          imageUrl: travelImageUrl,
          country: travelCountry,
          city: travelCity,
          travelYear,
          travelMonth,
          travelMonthName,
          status: 'planned',
          plannedDate: dateInput,
        },
        userId
      ),
      success: { message: i18nT('travel:components.travel.TravelStatusButton.dobavleno_v_plany_dfb57b79'), description: formatPlannedDate(dateInput) },
      error: {
        message: i18nT('travel:components.travel.TravelStatusButton.oshibka_1066f04c'),
        description: i18nT('travel:components.travel.TravelStatusButton.ne_udalos_sohranit_1db862ee'),
      },
    })
  }, [travelId, travelTitle, travelUrl, travelImageUrl, travelCountry, travelCity, travelYear, travelMonth, travelMonthName, userId, dateInput, run])

  const handleRemove = useCallback(async () => {
    setModalOpen(false)
    await run({
      key: 'travel-status',
      commit: () => removeTravelStatus(travelId, userId),
      success: { message: i18nT('travel:components.travel.TravelStatusButton.udaleno_iz_plana_91e9ba44'), type: 'info' },
    })
  }, [travelId, userId, run])

  const currentOption = current ? STATUS_OPTIONS.find((o) => o.key === current.status) : null

  const compactStyles = useMemo(() => StyleSheet.create({
    btn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
      paddingVertical: 8,
      paddingHorizontal: 8,
      borderRadius: 999,
      backgroundColor: 'rgba(0, 0, 0, 0.4)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.3)',
      minHeight: 44,
      minWidth: 44,
      maxWidth: 174,
      ...(Platform.OS === 'web' ? { backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', cursor: 'pointer' } as any : {}),
    },
    text: {
      color: colors.textOnDark,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '700',
      flexShrink: 1,
    },
  }), [colors.textOnDark])

  // Web-диалог ведёт боковые отступы сам; на native 16 px по бокам даёт панель
  // общего листа, строки добирают остаток (как пункты `ActionListSheet`).
  const rowInset = isWeb ? 20 : 8
  const dateInset = isWeb ? 20 : 4

  const styles = useMemo(() => StyleSheet.create({
    btn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      paddingVertical: 12,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      borderRadius: DESIGN_TOKENS.radii.pill,
      backgroundColor: current ? colors.primaryLight : colors.backgroundSecondary,
      borderWidth: 1,
      borderColor: current ? colors.primary : colors.borderLight,
      minHeight: 44,
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
    },
    btnText: {
      // На native текст в ряду сам не сжимается (`flexShrink: 0`).
      flexShrink: 1,
      fontSize: 15,
      fontWeight: '600',
      color: colors.primaryText,
    },
    btnDate: {
      fontSize: 13,
      fontWeight: '400',
      color: colors.textSecondary,
    },
    // #3192: нажимаемая рамка чипа `sm`. Сама она прозрачна и держит 44 px, а
    // отрицательные поля возвращают ряду действий высоту чипа: соседи по ряду —
    // те же 36 px, и рамка в потоке раздвигала бы ряд на 8 px.
    btnTargetSm: {
      justifyContent: 'center',
      minHeight: SM_TOUCH_TARGET_HEIGHT,
      marginVertical: -(SM_TOUCH_TARGET_HEIGHT - SM_CHIP_HEIGHT) / 2,
      borderRadius: DESIGN_TOKENS.radii.pill,
    },
    btnSm: {
      gap: DESIGN_TOKENS.spacing.xs,
      paddingVertical: 0,
      minHeight: SM_CHIP_HEIGHT,
      backgroundColor: colors.primaryLight,
      borderColor: current ? colors.primary : colors.primaryAlpha30,
    },
    btnTextSm: {
      fontSize: 13,
    },
    // overlay / sheet / handle / headerRow / sheetTitle / closeBtn — только web-диалог;
    // на native окно, шапку и ручку рисует `BottomSheet`.
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    sheet: {
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.xl,
      paddingTop: 8,
      paddingBottom: 24,
      maxHeight: '80%',
      width: 'min(520px, calc(100vw - 40px))',
      boxShadow: DESIGN_TOKENS.shadows.heavy,
    } as any,
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
      alignSelf: 'center',
      marginBottom: 16,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 20,
      paddingRight: 8,
      marginBottom: 12,
    },
    sheetTitle: {
      flex: 1,
      fontSize: 16,
      fontWeight: '700',
      color: colors.text,
    },
    closeBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 14,
      paddingHorizontal: rowInset,
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : { borderRadius: 12 }),
    },
    optionActive: {
      backgroundColor: colors.primaryLight,
    },
    optionIconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.backgroundSecondary,
    },
    optionIconWrapActive: {
      backgroundColor: colors.primaryLight,
    },
    optionLabel: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
    },
    optionHint: {
      fontSize: 13,
      color: colors.textMuted,
      marginTop: 1,
    },
    optionCheck: {
      marginLeft: 'auto' as any,
    },
    divider: {
      height: 1,
      backgroundColor: colors.borderLight,
      marginHorizontal: rowInset,
      marginVertical: 4,
    },
    removeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingVertical: 14,
      paddingHorizontal: rowInset,
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
    },
    removeText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.danger,
    },
    // В панели с ограниченной высотой список сжимается и прокручивается, а не растёт.
    bodyScroll: {
      flexGrow: 0,
    },
    dateSection: {
      paddingHorizontal: dateInset,
      paddingTop: 4,
      paddingBottom: 8,
    },
    dateSectionTitle: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.text,
      marginBottom: 4,
    },
    dateSectionHint: {
      fontSize: 13,
      color: colors.textMuted,
      lineHeight: 18,
      marginBottom: 10,
    },
    calendarWrap: {
      marginHorizontal: -16,
    },
    selectedDateBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: DESIGN_TOKENS.radii.md,
      backgroundColor: dateInput ? colors.primaryLight : colors.backgroundSecondary,
      borderWidth: 1,
      borderColor: dateInput ? colors.primary : colors.borderLight,
      marginTop: 2,
    },
    selectedDateText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.text,
    },
    dateError: {
      fontSize: 12,
      color: colors.danger,
      marginTop: 4,
    },
    dateActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 14,
    },
    dateCancelBtn: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: DESIGN_TOKENS.radii.pill,
      alignItems: 'center',
      backgroundColor: colors.backgroundSecondary,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    dateCancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    dateConfirmBtn: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: DESIGN_TOKENS.radii.pill,
      alignItems: 'center',
      backgroundColor: colors.primary,
    },
    dateConfirmText: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.surface,
    },
  }), [colors, current, dateInput, rowInset, dateInset])

  const closeModal = useCallback(() => setModalOpen(false), [])
  const sheetTitle = datePicking
    ? i18nT('travel:components.travel.TravelStatusButton.ukazhite_datu_poezdki_1a5b34eb')
    : i18nT('travel:components.travel.TravelStatusButton.dobavit_v_plan_c8d5333c')

  // --- sheet body (shared between the native bottom sheet and the web dialog) ---
  const statusList = (
    <ScrollView bounces={false} style={styles.bodyScroll}>
      {STATUS_OPTIONS.map((opt) => {
        const isActive = current?.status === opt.key
        return (
          <Pressable
            key={opt.key}
            style={[styles.option, isActive && styles.optionActive, globalFocusStyles.focusable]}
            onPress={() => handleSelectStatus(opt.key)}
            accessibilityRole="button"
            accessibilityLabel={opt.label}
            accessibilityHint={opt.hint}
            accessibilityState={{ selected: isActive }}
          >
            <View style={[styles.optionIconWrap, isActive && styles.optionIconWrapActive]}>
              <Feather name={opt.icon} size={20} color={isActive ? colors.primary : colors.textMuted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionLabel, isActive && { color: colors.primaryText }]}>
                {opt.label}
              </Text>
              <Text style={styles.optionHint}>{opt.hint}</Text>
            </View>
            {isActive && (
              <Feather name="check" size={18} color={colors.primaryDark} style={styles.optionCheck} />
            )}
          </Pressable>
        )
      })}

      {current && (
        <>
          <View style={styles.divider} />
          <Pressable
            style={[styles.removeRow, globalFocusStyles.focusable]}
            onPress={handleRemove}
            accessibilityRole="button"
            accessibilityLabel={i18nT('travel:components.travel.TravelStatusButton.ubrat_iz_plana_3eacfe85')}
          >
            <Feather name="trash-2" size={18} color={colors.danger} />
            <Text style={styles.removeText}>{i18nT('travel:components.travel.TravelStatusButton.ubrat_iz_plana_3eacfe85')}</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  )

  const dateSection = (
    <View style={styles.dateSection}>
      <Text style={styles.dateSectionTitle}>{i18nT('travel:components.travel.TravelStatusButton.data_poezdki_240d7a94')}</Text>
      <Text style={styles.dateSectionHint}>{i18nT('travel:components.travel.TravelStatusButton.vyberite_den_v_kalendare_0b5e3516')}</Text>
      <View style={styles.calendarWrap}>
        <MiniCalendar
          entries={[]}
          selectedDate={dateInput || null}
          focusDate={dateInput || current?.plannedDate || null}
          onDayPress={handleCalendarDateSelect}
          accentColor={colors.primary}
          accentSoftColor={colors.primaryLight}
        />
      </View>
      <View style={styles.selectedDateBox}>
        <Feather name="calendar" size={16} color={dateInput ? colors.primary : colors.textMuted} />
        <Text style={styles.selectedDateText}>
          {dateInput ? i18nT('travel:components.travel.TravelStatusButton.vybrano_value1_35052aee', { value1: formatPlannedDate(dateInput) }) : i18nT('travel:components.travel.TravelStatusButton.data_ne_vybrana_40b85060')}
        </Text>
      </View>
      {!!dateError && <Text style={styles.dateError}>{dateError}</Text>}
      <View style={styles.dateActions}>
        <Pressable
          style={[styles.dateCancelBtn, globalFocusStyles.focusable]}
          onPress={() => setDatePicking(false)}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.travel.TravelStatusButton.nazad_k_vyboru_statusa_582b29fd')}
        >
          <Text style={styles.dateCancelText}>{i18nT('travel:components.travel.TravelStatusButton.nazad_ef2effb6')}</Text>
        </Pressable>
        <Pressable
          style={[styles.dateConfirmBtn, globalFocusStyles.focusable]}
          onPress={handleConfirmDate}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.travel.TravelStatusButton.sohranit_datu_ef1c2904')}
        >
          <Text style={styles.dateConfirmText}>{i18nT('travel:components.travel.TravelStatusButton.sohranit_0d739b23')}</Text>
        </Pressable>
      </View>
    </View>
  )

  // Native: панель общего листа ограничена по высоте — на низком экране календарь
  // с кнопками прокручивается, а не обрезается. Web-диалог остаётся как был.
  const sheetBody = !datePicking ? statusList : isWeb ? dateSection : (
    <ScrollView bounces={false} style={styles.bodyScroll}>{dateSection}</ScrollView>
  )

  // --- modal JSX (shared between compact and full) ---
  // Native: общий нижний лист — свайп вниз, граница касаний и нижний отступ живут
  // в `BottomSheet`, своей копии Modal/ручки/жеста здесь нет (#2230). Web: это
  // диалог по центру, а не нижний лист — закрывается ✕ и кликом по затемнению.
  const modalJsx = isWeb ? (
    <Modal
      visible={modalOpen}
      transparent
      animationType="slide"
      onRequestClose={closeModal}
    >
      <Pressable style={styles.overlay} onPress={closeModal} accessible={false}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()} accessible={false}>
          <View>
            <View style={styles.handle} />
            <View style={styles.headerRow}>
              <Text style={styles.sheetTitle}>{sheetTitle}</Text>
              <Pressable
                style={[styles.closeBtn, globalFocusStyles.focusable]}
                onPress={closeModal}
                accessibilityRole="button"
                accessibilityLabel={i18nT('common:action.close')}
                hitSlop={8}
              >
                <Feather name="x" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
          </View>
          {sheetBody}
        </Pressable>
      </Pressable>
    </Modal>
  ) : (
    <BottomSheet visible={modalOpen} onClose={closeModal} title={sheetTitle}>
      {sheetBody}
    </BottomSheet>
  )

  // Compact mode — small overlay button with a visible status label.
  if (compact) {
    const compactAccessibilityLabel = currentOption
      ? currentOption.label
      : idleAccessibilityLabel ?? i18nT('travel:components.travel.TravelStatusButton.dobavit_v_plan_c8d5333c')
    const compactTitle = !currentOption && idleAccessibilityLabel
      ? idleAccessibilityLabel
      : i18nT('travel:components.travel.TravelStatusButton.upravlenie_statusom_puteshestviya_443c9fae')
    const compactLabel = currentOption?.label ?? idleLabel ?? null
    const compactIcon = (
      <Feather
        name={currentOption?.icon ?? 'plus-circle'}
        size={20}
        color={current ? colors.primary : 'rgba(255, 255, 255, 0.85)'}
      />
    )

    if (Platform.OS === 'web') {
      // Icon-only by default; the label reveals on hover — desktop web only.
      const showCompactLabel = Boolean(compactLabel) && !isMobile && hovered
      return (
        <>
          <View
            ref={webTitleRef(compactTitle)}
            style={[compactStyles.btn, globalFocusStyles.focusable]}
            {...({
              tabIndex: 0,
              role: 'button',
              'aria-label': nameInWebAccessibility
                ? i18nT('sharedStatic:cardAction.accessibleName', { action: compactAccessibilityLabel, name: travelTitle })
                : compactAccessibilityLabel,
              'aria-pressed': Boolean(current),
              dataSet: { cardAction: 'true' },
              onClick: handleMainPress,
              onMouseEnter: isMobile ? undefined : () => setHovered(true),
              onMouseLeave: isMobile ? undefined : () => setHovered(false),
              onMouseDown: stopWebCardPropagation,
              onMouseUp: stopWebCardPropagation,
              onPointerDown: stopWebCardPropagation,
              onPointerUp: stopWebCardPropagation,
              onTouchStart: stopWebCardPropagation,
              onTouchEnd: stopWebCardPropagation,
              onKeyDown: (e: any) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handleMainPress(e)
                }
              },
            } as any)}
          >
            {compactIcon}
            {showCompactLabel ? (
              <Text style={compactStyles.text} numberOfLines={1}>
                {compactLabel}
              </Text>
            ) : null}
          </View>
          {modalJsx}
        </>
      )
    }

    // Native (mobile) — icon-only, no label.
    return (
      <>
        <Pressable
          style={[compactStyles.btn, globalFocusStyles.focusable]}
          onPress={handleMainPress}
          accessibilityRole="button"
          accessibilityLabel={compactAccessibilityLabel}
          accessibilityHint={i18nT('travel:components.travel.TravelStatusButton.upravlenie_statusom_puteshestviya_443c9fae')}
          hitSlop={6}
        >
          {compactIcon}
        </Pressable>
        {modalJsx}
      </>
    )
  }

  const isSmall = size === 'sm'
  const mainLabel = currentOption?.label ?? idleLabel ?? i18nT('travel:components.travel.TravelStatusButton.addToPlanFallback')
  const mainContent = (
    <>
      <Feather
        name={currentOption?.icon ?? 'plus-circle'}
        size={isSmall ? 16 : 20}
        color={current ? colors.primary : isSmall ? colors.primaryText : colors.textMuted}
      />
      {/* Дата — внутри текста подписи: в доле ряда (`ButtonGroup`) подпись переносится по
          словам, а два соседних текста на native выходили за край пилюли. */}
      <Text style={[styles.btnText, isSmall && styles.btnTextSm]}>
        {mainLabel}
        {current && current.status === 'planned' && current.plannedDate ? (
          <Text style={styles.btnDate}>{` · ${formatPlannedDate(current.plannedDate)}`}</Text>
        ) : null}
      </Text>
    </>
  )

  return (
    <>
      <Pressable
        // `md`: кнопка сама и есть видимая пилюля 44 px. `sm`: нажимается прозрачная
        // рамка 44 px, а пилюля 36 px лежит внутри неё (#3192).
        style={isSmall
          ? [styles.btnTargetSm, globalFocusStyles.focusable, style]
          : [styles.btn, globalFocusStyles.focusable, style]}
        onPress={handleMainPress}
        accessibilityRole="button"
        accessibilityLabel={mainLabel}
        accessibilityHint={i18nT('travel:components.travel.TravelStatusButton.upravlenie_statusom_puteshestviya_443c9fae')}
      >
        {isSmall ? (
          <View style={[styles.btn, styles.btnSm]} testID="travel-status-chip">{mainContent}</View>
        ) : mainContent}
      </Pressable>

      {modalJsx}
    </>
  )
}
