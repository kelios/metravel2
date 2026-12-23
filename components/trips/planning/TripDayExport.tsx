import React, { useState } from 'react'
import { Platform, Text, View } from 'react-native'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import Chip from '@/components/ui/Chip'
import { buildGpx, buildKml, downloadTextFileWeb } from '@/utils/routeExport'
import type { PlannedTrip } from '@/api/plannedTrips'
import { useThemedColors } from '@/hooks/useTheme'
import { usedRouteDays, hikeDayDate } from './routePointDays'
import { selectedDayExport } from './tripDayExportModel'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'

/** Web-only user-requested day download, never sends data to an external provider. */
export default function TripDayExport({ trip }: { trip: PlannedTrip }) {
  const colors = useThemedColors()
  const [day, setDay] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const days = usedRouteDays(trip.route)
  if (Platform.OS !== 'web' || !days.length) return null
  const result = day === null ? null : selectedDayExport(trip, day)
  const save = (format: 'gpx' | 'kml') => {
    if (!result) return
    setFailed(false)
    try { if (!downloadTextFileWeb(format === 'gpx' ? buildGpx(result.input) : buildKml(result.input))) setFailed(true) }
    catch { setFailed(true) }
  }
  return <View style={{ gap: 6 }} testID="trip-day-export">
    <Text style={{ color: colors.text, fontWeight: '600' }}>{i18nT('trips:dayExport.heading')}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {days.map(value => {
        const date = hikeDayDate(trip.startDate, value)
        return <Chip key={value} selected={day === value} onPress={() => { setDay(value === day ? null : value); setFailed(false) }}
          label={[i18nT('trips:dayExport.day', { day: formatInteger(value) }), date].filter(Boolean).join(' · ')}
          testID={`trip-day-export-${value}`}/>
      })}
    </View>
    {day !== null && !result && <Text style={{ color: colors.textMuted }}>{i18nT('trips:dayExport.noPoints')}</Text>}
    {result && <>
      {result.approximate && <Text style={{ color: colors.text }}>{i18nT('trips:dayExport.warning')}</Text>}
      <ButtonGroup size="sm">
        <Button label={i18nT('trips:dayExport.gpx')} variant="secondary" testID="trip-day-download-gpx" onPress={() => save('gpx')}/>
        <Button label={i18nT('trips:dayExport.kml')} variant="secondary" testID="trip-day-download-kml" onPress={() => save('kml')}/>
      </ButtonGroup>
    </>}
    {failed && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{i18nT('trips:dayExport.failed')}</Text>}
  </View>
}
