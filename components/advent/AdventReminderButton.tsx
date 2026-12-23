import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { ADVENT_ROUTE, isoDateToLocalMidnight } from '@/constants/advent'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { formatDate, formatNumber } from '@/i18n/format'
import { ADVENT_REMINDER_HOUR, adventReminderFilename, buildAdventReminderIcs, getAdventReminderSchedule, parseAdventReminderTime } from '@/utils/advent/adventIcs'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { buildCanonicalUrl } from '@/utils/seo'

const localIso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const useCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect
const DEFAULT_TIME = `${String(ADVENT_REMINDER_HOUR).padStart(2, '0')}:00`
type Download = (blob: Blob, filename: string) => boolean
let downloadLoader: Promise<Download> | null = null
/** Один загрузчик на модуль, как у шеринга (`useAdventCardShare`): сбой загрузки сбрасывается, следующий клик повторяет. */
const loadDownload = (): Promise<Download> => {
  downloadLoader ??= Promise.resolve(import('@/utils/downloadUrlOnWeb'))
    .then((module) => module.downloadBlobOnWeb)
    .catch((error: unknown) => {
      downloadLoader = null
      throw error
    })
  return downloadLoader
}

type Props = {
  doors: readonly AdventDoorView[]
  todayIso: string
  now: Date
  year: number
  /** Где стоит кнопка — для аналитики: док-панель или тизер «Завтра». */
  placement: 'dock' | 'next'
}

/**
 * «Добавить в календарь» (#3517): ежедневное напоминание до 24 декабря файлом `.ics`.
 * Только web: на native открыть `.ics` без новой зависимости нечем (решение в docs).
 * После последней основной дверцы кнопки нет — напоминать не о чем.
 */
function AdventReminderButton({ doors, todayIso, now, year, placement }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [saved, setSaved] = useState(false)
  const [localTime, setLocalTime] = useState(DEFAULT_TIME)
  const time = parseAdventReminderTime(localTime)
  const request = useRef(0)
  const changeTime = (value: string) => { request.current++; setSaved(false); setLocalTime(value) }
  const range = useMemo(() => {
    const main = doors.filter((door) => !door.bonus).map((door) => door.date).sort()
    return main.length ? { firstIso: main[0], lastIso: main[main.length - 1] } : null
  }, [doors])
  // Re-evaluate the preview at the selected cutoff and local midnight, not
  // only at the fixed 09:00 default. A still-open dock can cross either boundary.
  const [clock, setClock] = useState(Date.now)
  const current = useMemo(() => new Date(Math.max(clock, now.getTime())), [clock, now])
  const effectiveToday = localIso(now) === todayIso ? localIso(current) : todayIso
  useEffect(() => {
    if (Platform.OS !== 'web' || !range || effectiveToday > range.lastIso) return
    const refresh = () => setClock(Date.now())
    const actual = new Date(Math.max(Date.now(), now.getTime()))
    const midnight = new Date(actual); midnight.setHours(24, 0, 0, 0)
    const cutoff = new Date(actual)
    if (time !== null) cutoff.setHours(Math.floor(time / 60), time % 60, 0, 0)
    const boundary = time !== null && cutoff > actual ? Math.min(cutoff.getTime(), midnight.getTime()) : midnight.getTime()
    const timer = setTimeout(refresh, Math.max(1, boundary - actual.getTime()))
    if (typeof window !== 'undefined') window.addEventListener('focus', refresh)
    return () => { clearTimeout(timer); if (typeof window !== 'undefined') window.removeEventListener('focus', refresh) }
  }, [range, now, todayIso, time, clock, effectiveToday])
  const summary = i18nT('adventStatic:reminder.summary')
  const description = i18nT('adventStatic:reminder.description')
  const input = useMemo(() => ({
    todayIso: effectiveToday,
    localTime,
    now: current,
    year,
    summary,
    description,
    url: buildCanonicalUrl(ADVENT_ROUTE),
  }), [current, effectiveToday, localTime, year, summary, description])
  // Invalidates pending clicks even when a campaign/range/time changes and
  // then returns to the same selection; a fresh clock alone is not a selection.
  const firstIso = range?.firstIso
  const lastIso = range?.lastIso
  useCommitEffect(() => {
    request.current++
    return () => { request.current++ }
  }, [year, firstIso, lastIso, localTime, placement])
  const latest = useRef({ input, range, now, todayIso })
  useCommitEffect(() => {
    latest.current = { input, range, now, todayIso }
  }, [input, range, now, todayIso])
  const schedule = range && getAdventReminderSchedule({ ...input, ...range })
  const visible = Platform.OS === 'web' && !!range && effectiveToday <= range.lastIso
  // Помощник скачивания — лениво, при появлении кнопки (#3517): статический импорт делал
  // `downloadUrlOnWeb` общим модулем адвента, квестов и статьи, план слияния чанков
  // перестраивался, и главная получала чужой код каталога квестов (бюджет eager, +3,7 КБ).
  useEffect(() => {
    if (visible) loadDownload().catch(() => {})
  }, [visible])

  const handlePress = useCallback(() => {
    if (!range || time === null) return
    // Обычно модуль уже загружен; иначе (или после сбоя загрузки) — догружаем по клику.
    const revision = ++request.current
    loadDownload()
      .then((download) => {
        if (revision !== request.current) return
        const currentSelection = latest.current
        if (!currentSelection.range) return
        // The lazy module may resolve after the selected cutoff or midnight.
        // Generate only now, from the latest committed campaign and local clock.
        const fresh = new Date(Math.max(Date.now(), currentSelection.now.getTime()))
        const today = localIso(currentSelection.now) === currentSelection.todayIso
          ? localIso(fresh) : currentSelection.todayIso
        const ics = buildAdventReminderIcs({
          ...currentSelection.input, ...currentSelection.range, todayIso: today, now: fresh,
        })
        if (!ics || !download(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), adventReminderFilename(year))) return
        setSaved(true)
        sendAnalyticsEvent('Advent_ReminderAdd', { placement })
      })
      .catch(() => {})
  }, [range, year, placement, time])

  if (!visible) return null
  const dateLabel = (iso: string) => formatDate(isoDateToLocalMidnight(iso), { day: 'numeric', month: 'long' })
  const dates = schedule ? (schedule.startIso === schedule.lastIso
    ? dateLabel(schedule.startIso)
    : `${dateLabel(schedule.startIso)} – ${dateLabel(schedule.lastIso)}`) : null

  return (
    <View style={styles.wrap}>
      <TextInput value={localTime} maxLength={5} onChangeText={changeTime} placeholder={DEFAULT_TIME}
        accessibilityLabel={i18nT('adventStatic:reminder.timeChoice')} testID={`advent-reminder-${placement}-time`}
        style={[styles.time, { color: colors.text, borderColor: colors.border }]} />
      {time === null ? <Text style={styles.hint} accessibilityLiveRegion="polite">{i18nT('adventStatic:reminder.invalidTime')}</Text> : null}
      {time !== null && !schedule ? <Text style={styles.hint} accessibilityLiveRegion="polite">{i18nT('adventStatic:reminder.noRemainingAtTime')}</Text> : null}
      {schedule && dates ? <><Text style={styles.hint} testID={`advent-reminder-${placement}-schedule`}>
        {i18nT('adventStatic:reminder.schedule', {
          dates,
          total: formatNumber(schedule.count),
          time: schedule.localTime,
        })}
      </Text>
      <Button
        label={i18nT('adventStatic:reminder.add')}
        variant="outline"
        size="sm"
        icon={<Feather name="calendar" size={16} color={colors.primaryDark} />}
        onPress={handlePress}
        labelNumberOfLines={2}
        testID={`advent-reminder-${placement}`}
      /></> : null}
      {saved ? (
        <Text style={styles.hint} testID={`advent-reminder-${placement}-saved`} accessibilityLiveRegion="polite">
          {i18nT('adventStatic:reminder.saved')}
        </Text>
      ) : null}
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrap: { gap: DESIGN_TOKENS.spacing.xxs, alignItems: 'flex-start' },
    time: { minHeight: 44, minWidth: 100, paddingHorizontal: 10, borderWidth: 1, borderRadius: 8 },
    hint: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  })

export default memo(AdventReminderButton)
