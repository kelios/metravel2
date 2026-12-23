import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform, useWindowDimensions } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { globalFocusStyles } from '@/styles/globalFocus'
import { getTravelStatusCalendarDate, parseTravelStatusDateParts, type TravelStatusEntry } from '@/stores/travelStatusStore'
import { translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'
import { webViewKeyboardProps } from '@/utils/webProps'

const capitalize = (value: string) =>
  value ? value.charAt(0).toLocaleUpperCase() + value.slice(1) : value

const getMonthName = (year: number, month: number) =>
  capitalize(formatDate(new Date(year, month - 1, 1), { month: 'long' }))

const getWeekdayNames = () => Array.from({ length: 7 }, (_, index) =>
  capitalize(formatDate(new Date(2024, 0, index + 1), { weekday: 'short' }).replace(/\.$/, '')),
)

type Props = {
  entries: TravelStatusEntry[]
  onDayPress?: (dateStr: string) => void
  selectedDate?: string | null
  focusDate?: string | null
  keyboardNavigation?: boolean
  showTodayAction?: boolean
  /**
   * Пользователь листнул месяц стрелкой (`YYYY-MM`). Вызывается только на
   * действие, не на смену `focusDate`: экран календаря пишет месяц в адрес
   * (#4100) и отдаёт его обратно через `focusDate`.
   */
  onMonthChange?: (month: string) => void
  accentColor?: string
  accentSoftColor?: string
}

export default function MiniCalendar({
  entries,
  onDayPress,
  selectedDate,
  focusDate,
  keyboardNavigation = false,
  showTodayAction = false,
  onMonthChange,
  accentColor,
  accentSoftColor,
}: Props) {
  const colors = useThemedColors()
  // Seven 44dp targets need 308dp; below 360dp reclaim the decorative gutters.
  const compactGrid = useWindowDimensions().width < 360
  const markColor = accentColor ?? colors.primary
  const markSoftColor = accentSoftColor ?? colors.primaryLight
  const today = new Date()

  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1) // 1-based
  const [keyboardDay, setKeyboardDay] = useState<string | null>(null)
  const monthName = getMonthName(year, month)
  const weekdayNames = getWeekdayNames()

  useEffect(() => {
    const focusedParts = parseTravelStatusDateParts(focusDate)
    if (!focusedParts) return

    setYear(focusedParts.year)
    setMonth(focusedParts.month)
  }, [focusDate])

  // ISO-даты с поездками текущего месяца
  const markedDates = useMemo(() => {
    const set = new Set<string>()
    entries.forEach((e) => {
      const calendarDate = getTravelStatusCalendarDate(e)
      const dateParts = parseTravelStatusDateParts(calendarDate)
      if (dateParts?.year === year && dateParts.month === month && calendarDate) {
        set.add(calendarDate)
      }
    })
    return set
  }, [entries, year, month])

  // Первый день недели месяца (0=Mon..6=Sun)
  const firstDayOfWeek = useMemo(() => {
    const d = new Date(year, month - 1, 1)
    return (d.getDay() + 6) % 7 // shift so Monday = 0
  }, [year, month])

  const daysInMonth = useMemo(() =>
    new Date(year, month, 0).getDate(),
  [year, month])

  const shiftMonth = useCallback((delta: -1 | 1) => {
    const shifted = new Date(year, month - 1 + delta, 1)
    const nextYear = shifted.getFullYear()
    const nextMonthNumber = shifted.getMonth() + 1
    setYear(nextYear)
    setMonth(nextMonthNumber)
    onMonthChange?.(`${nextYear}-${String(nextMonthNumber).padStart(2, '0')}`)
  }, [month, onMonthChange, year])

  const prevMonth = useCallback(() => shiftMonth(-1), [shiftMonth])
  const nextMonth = useCallback(() => shiftMonth(1), [shiftMonth])

  const goToCurrentMonth = () => {
    const now = new Date()
    const nextYear = now.getFullYear()
    const nextMonthNumber = now.getMonth() + 1
    setYear(nextYear)
    setMonth(nextMonthNumber)
    onMonthChange?.(`${nextYear}-${String(nextMonthNumber).padStart(2, '0')}`)
  }

  const toDayStr = (day: number) =>
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

  const todayStr = useMemo(() =>
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
  // computed once on mount: today's date is fixed for the component lifetime
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [])

  const styles = useMemo(() => StyleSheet.create({
    container: {
      backgroundColor: colors.surface,
      borderRadius: DESIGN_TOKENS.radii.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      overflow: 'hidden',
      marginHorizontal: compactGrid ? 0 : 16,
      marginBottom: 12,
      ...(Platform.OS === 'web'
        ? {
            alignSelf: 'stretch',
          } as any
        : null),
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderLight,
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      fontSize: 16,
      fontWeight: '700',
      color: colors.text,
    },
    navBtn: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 6,
      borderRadius: DESIGN_TOKENS.radii.sm,
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
    },
    todayAction: {
      minHeight: 44,
      minWidth: 44,
      alignSelf: 'center',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 12,
    },
    todayActionText: {
      color: colors.primaryText,
      fontWeight: '600',
      fontSize: 13,
    },
    dayNamesRow: {
      flexDirection: 'row',
      paddingHorizontal: compactGrid ? 4 : 8,
      paddingTop: 8,
      paddingBottom: 4,
    },
    dayName: {
      flex: 1,
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '600',
      color: colors.textMuted,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      paddingHorizontal: compactGrid ? 4 : 8,
      paddingBottom: 12,
    },
    cell: {
      width: `${100 / 7}%` as any,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    /**
     * Тач-таргет дня — прозрачная рамка 44×44 вокруг видимого кружка 32dp.
     * `hitSlop` тут не добирал: ячейка сетки обтягивала кнопку и срезала его
     * (#1274, тот же приём, что `MAP_TOOLBAR_TOUCH_TARGET_SIZE`).
     */
    dayBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      ...(Platform.OS === 'web' ? { cursor: 'pointer' } as any : {}),
    },
    /** Видимый кружок дня — размер прежний. */
    dayShape: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayBtnToday: {
      borderWidth: 1.5,
      borderColor: markColor,
    },
    dayBtnSelected: {
      backgroundColor: markColor,
    },
    dayBtnMarked: {
      backgroundColor: markSoftColor,
    },
    dayText: {
      fontSize: 13,
      fontWeight: '500',
      color: colors.text,
    },
    dayTextSelected: {
      color: colors.surface,
      fontWeight: '700',
    },
    dayTextMuted: {
      color: colors.textMuted,
    },
    dot: {
      position: 'absolute',
      bottom: 2,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: markColor,
    },
  }), [colors, markColor, markSoftColor, compactGrid])

  // Build grid cells
  const cells: Array<{ day: number | null }> = useMemo(() => {
    const arr: Array<{ day: number | null }> = []
    for (let i = 0; i < firstDayOfWeek; i++) arr.push({ day: null })
    for (let d = 1; d <= daysInMonth; d++) arr.push({ day: d })
    // pad to multiple of 7
    while (arr.length % 7 !== 0) arr.push({ day: null })
    return arr
  }, [firstDayOfWeek, daysInMonth])

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={[styles.navBtn, globalFocusStyles.focusable]}
          onPress={prevMonth}
          accessibilityRole="button"
          accessibilityLabel={i18nT('calendar:components.calendar.MiniCalendar.predyduschiy_mesyats_eee6533d')}
        >
          <Feather name="chevron-left" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {monthName} {year}
        </Text>
        <Pressable
          style={[styles.navBtn, globalFocusStyles.focusable]}
          onPress={nextMonth}
          accessibilityRole="button"
          accessibilityLabel={i18nT('calendar:components.calendar.MiniCalendar.sleduyuschiy_mesyats_116fbea3')}
        >
          <Feather name="chevron-right" size={20} color={colors.text} />
        </Pressable>
      </View>
      {showTodayAction ? (
        <Pressable
          style={[styles.todayAction, globalFocusStyles.focusable]}
          onPress={goToCurrentMonth}
          accessibilityRole="button"
          testID="calendar-current-month"
        >
          <Text style={styles.todayActionText}>{i18nT('calendarStatic:currentMonth')}</Text>
        </Pressable>
      ) : null}


      {/* Day names */}
      <View style={styles.dayNamesRow}>
        {weekdayNames.map((name) => (
          <Text key={name} style={styles.dayName}>{name}</Text>
        ))}
      </View>

      {/* Grid */}
      <View style={styles.grid}>
        {cells.map((cell, idx) => {
          if (!cell.day) {
            return <View key={`empty-${idx}`} style={styles.cell} />
          }
          const dayStr = toDayStr(cell.day)
          const isToday = dayStr === todayStr
          const isSelected = dayStr === selectedDate
          const isMarked = markedDates.has(dayStr)
          const focusedDay = [keyboardDay, selectedDate, todayStr].find(value => value?.startsWith(dayStr.slice(0, 7))) ?? toDayStr(1)

          return (
            <View key={dayStr} style={styles.cell}>
              <Pressable
                style={[styles.dayBtn, globalFocusStyles.focusable]}
                onPress={() => onDayPress?.(dayStr)}
                accessibilityRole="button"
                accessibilityLabel={`${formatDate(new Date(year, month - 1, cell.day), { day: 'numeric', month: 'long' })}${isMarked ? i18nT('calendar:components.calendar.MiniCalendar.est_poezdki_931b418d') : ''}`}
                {...(Platform.OS === 'web' && keyboardNavigation ? {
                  tabIndex: dayStr === focusedDay ? 0 as const : -1 as const,
                  'aria-pressed': isSelected,
                  'aria-current': isToday ? 'date' as const : undefined,
                  nativeID: `mini-calendar-day-${dayStr}`,
                  onFocus: () => setKeyboardDay(dayStr),
                  ...webViewKeyboardProps({ onKeyDown: (event) => {
                    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                    const offset = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[event.key]
                    if (offset == null) return
                    event.preventDefault()
                    const day = (cell.day ?? 0) + offset
                    if (day >= 1 && day <= daysInMonth) document.getElementById(`mini-calendar-day-${toDayStr(day)}`)?.focus()
                  } }),
                } : { accessibilityState: { selected: isSelected } })}
                testID={`mini-calendar-day-${dayStr}`}
              >
                <View
                  style={[
                    styles.dayShape,
                    isMarked && !isSelected && styles.dayBtnMarked,
                    isToday && !isSelected && styles.dayBtnToday,
                    isSelected && styles.dayBtnSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      isSelected && styles.dayTextSelected,
                    ]}
                  >
                    {cell.day}
                  </Text>
                  {isMarked && !isSelected && <View style={styles.dot} />}
                </View>
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}
