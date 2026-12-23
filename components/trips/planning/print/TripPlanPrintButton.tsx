// components/trips/planning/print/TripPlanPrintButton.tsx
// #2068/#2102: «Распечатать план» во вкладке «Экспорт». Печать — через printHtml:
// окно браузера на web, системный диалог в приложениях (если в сборке есть модуль печати).
import React, { useCallback, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import type { PlannedTrip } from '@/api/plannedTripsTypes'
import Button from '@/components/ui/Button'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { isPrintAvailable } from '@/utils/printHtml'
import { trackRouteExported } from '@/utils/tripAnalytics'
import { printTripPlan } from './printTripPlan'

interface Props {
  /** Поездка с разрешённой геометрией — та же, что у кнопок GPX/KML. */
  trip: PlannedTrip
}

function TripPlanPrintButton({ trip }: Props) {
  const colors = useThemedColors()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePress = useCallback(() => {
    if (busy) return
    setBusy(true)
    setError(null)
    // printTripPlan резервирует окно до первого await — вызов обязан остаться
    // синхронным продолжением клика.
    printTripPlan(trip)
      .then((result) => {
        if (result === 'printed') trackRouteExported(trip.id, 'print')
        else if (result === 'unavailable') setError(i18nT('common:print.unavailable'))
      })
      .catch(() => setError(i18nT('trips:components.trips.planning.print.button.error')))
      .finally(() => setBusy(false))
  }, [busy, trip])

  if (!isPrintAvailable()) return null

  return (
    <View style={styles.wrap} testID="trip-plan-print">
      <Text style={[styles.label, { color: colors.text }]}>{i18nT('trips:components.trips.planning.print.section.title')}</Text>
      <Text style={[styles.hint, { color: colors.textMuted }]}>{i18nT('trips:components.trips.planning.print.button.hint')}</Text>
      <View style={styles.row}>
        <Button
          label={i18nT('trips:components.trips.planning.print.button.label')}
          accessibilityLabel={busy ? i18nT('trips:components.trips.planning.print.button.preparing') : undefined}
          onPress={handlePress}
          variant="outline"
          loading={busy}
          disabled={busy}
          icon={<Feather name="printer" size={16} color={colors.primaryDark} />}
          testID="trip-plan-print-button"
        />
      </View>
      {error ? (
        <Text style={[styles.hint, { color: colors.danger }]} testID="trip-plan-print-error">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: 4 },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})

export default React.memo(TripPlanPrintButton)
