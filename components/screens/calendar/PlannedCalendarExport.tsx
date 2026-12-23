import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Platform, Pressable, Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { formatDate, formatNumber } from '@/i18n/format'
import { globalFocusStyles } from '@/styles/globalFocus'
import { buildPlannedCalendarIcs, confirmedPlannedDate } from '@/utils/plannedCalendarIcs'
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope'
import type { TravelStatusEntry } from '@/stores/travelStatusStore'

const useCommitEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Local file only; does not create device calendar events or transmit entries. */
export default function PlannedCalendarExport({ owner, entries }: { owner: string; entries: readonly TravelStatusEntry[] }) {
  const colors = useThemedColors()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Map<string, string>>(() => new Map())
  const [error, setError] = useState(false)
  const request = useRef(0)
  const session = useRef<SettingsOwnerScope | null>(null)
  const currentEntries = useRef(entries)
  useCommitEffect(() => {
    currentEntries.current = entries
    request.current++
    return () => { request.current++ }
  }, [entries, owner])
  const eligible = entries.filter(entry => confirmedPlannedDate(entry))
  const chosen = eligible.filter(entry => selected.get(String(entry.id)) === confirmedPlannedDate(entry))
  const count = chosen.length
  const toggleOpen = () => {
    request.current++
    setSelected(new Map())
    setError(false)
    if (open) { session.current = null; setOpen(false); return }
    session.current = captureSettingsOwnerScope(owner)
    if (session.current) setOpen(true)
  }
  const toggle = (id: string, date: string) => {
    if (!session.current?.isCurrent()) { toggleOpen(); return }
    request.current++
    setError(false)
    setSelected(previous => {
      const next = new Map(previous)
      if (next.get(id) === date) next.delete(id)
      else next.set(id, date)
      return next
    })
  }
  const save = async () => {
    const scope = session.current
    if (!scope?.isCurrent() || !count) return
    const revision = ++request.current
    setError(false)
    try {
      const { downloadBlobOnWeb } = await import('@/utils/downloadUrlOnWeb')
      if (revision !== request.current || !scope.isCurrent()) return
      const ids = new Set(currentEntries.current.filter(entry => selected.get(String(entry.id)) === confirmedPlannedDate(entry)).map(entry => String(entry.id)))
      const ics = buildPlannedCalendarIcs(currentEntries.current, ids, new Date())
      if (!ics || !downloadBlobOnWeb(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'metravel-planned-trips.ics')) setError(true)
    } catch {
      if (revision === request.current && scope.isCurrent()) setError(true)
    }
  }
  if (Platform.OS !== 'web' || !entries.length) return null
  return <View style={{ gap: 8 }} testID="calendar-planned-export">
    {!eligible.length || eligible.length < entries.length ? <Text style={{ color: colors.textMuted }}>
      {i18nT('calendarStatic:export.confirmedOnly')}
    </Text> : null}
    {eligible.length ? <Button label={i18nT(open ? 'calendarStatic:export.close' : 'calendarStatic:export.open')}
      variant="outline" onPress={toggleOpen} testID="calendar-export-select" /> : null}
    {open && eligible.length ? <View style={{ gap: 8 }}>
      {eligible.map(entry => {
        const id = String(entry.id)
        const date = confirmedPlannedDate(entry)!
        const checked = selected.get(id) === date
        return <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked }}
          style={[globalFocusStyles.focusable, { minHeight: 48, borderColor: checked ? colors.primary : colors.border, borderWidth: 1,
            padding: 8, justifyContent: 'center', borderRadius: 8 }]} onPress={() => toggle(id, date)} testID={`calendar-export-${id}`}>
          <Text style={{ color: colors.text, fontWeight: checked ? '600' : '400' }}>{entry.title}</Text>
          <Text style={{ color: colors.textMuted }}>{formatDate(new Date(`${date}T00:00:00`), { dateStyle: 'medium' })}</Text>
        </Pressable>
      })}
      <Text style={{ color: colors.textMuted }} accessibilityLiveRegion="polite">
        {i18nT('calendarStatic:export.selected', { total: formatNumber(count) })}
      </Text>
      <Text style={{ color: colors.textMuted }}>{i18nT('calendarStatic:export.localFile')}</Text>
      <Button label={i18nT('calendarStatic:export.download')} onPress={() => void save()} disabled={!count}
        testID="calendar-export-download" />
      {error ? <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">{i18nT('calendarStatic:export.failed')}</Text> : null}
    </View> : null}
  </View>
}
