import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { ADVENT_ROUTE } from '@/constants/advent'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { adventReminderFilename, buildAdventReminderIcs } from '@/utils/advent/adventIcs'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { buildCanonicalUrl } from '@/utils/seo'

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
  const range = useMemo(() => {
    const main = doors.filter((door) => !door.bonus).map((door) => door.date).sort()
    return main.length ? { first: main[0], last: main[main.length - 1] } : null
  }, [doors])
  // Час нужен настоящий: `now` кампании меняется только в полночь (он здесь — повод
  // пересобрать файл в новый день), а успеет ли сегодняшнее напоминание, решает 09:00.
  const ics = useMemo(() => range
    ? buildAdventReminderIcs({
        firstIso: range.first,
        lastIso: range.last,
        todayIso,
        now: new Date(Math.max(Date.now(), now.getTime())),
        year,
        summary: i18nT('adventStatic:reminder.summary'),
        description: i18nT('adventStatic:reminder.description'),
        url: buildCanonicalUrl(ADVENT_ROUTE),
      })
    : null, [range, todayIso, now, year])

  const visible = Platform.OS === 'web' && !!ics
  // Помощник скачивания — лениво, при появлении кнопки (#3517): статический импорт делал
  // `downloadUrlOnWeb` общим модулем адвента, квестов и статьи, план слияния чанков
  // перестраивался, и главная получала чужой код каталога квестов (бюджет eager, +3,7 КБ).
  useEffect(() => {
    if (visible) loadDownload().catch(() => {})
  }, [visible])

  const handlePress = useCallback(() => {
    if (!ics) return
    // Обычно модуль уже загружен; иначе (или после сбоя загрузки) — догружаем по клику.
    loadDownload()
      .then((download) => {
        if (!download(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), adventReminderFilename(year))) return
        setSaved(true)
        sendAnalyticsEvent('Advent_ReminderAdd', { placement })
      })
      .catch(() => {})
  }, [ics, year, placement])

  if (!visible) return null

  return (
    <View style={styles.wrap}>
      <Button
        label={i18nT('adventStatic:reminder.add')}
        variant="outline"
        size="sm"
        icon={<Feather name="calendar" size={16} color={colors.primaryDark} />}
        onPress={handlePress}
        labelNumberOfLines={2}
        testID={`advent-reminder-${placement}`}
      />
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
    hint: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  })

export default memo(AdventReminderButton)
