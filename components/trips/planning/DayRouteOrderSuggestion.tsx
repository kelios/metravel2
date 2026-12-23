import React, { useState } from 'react'
import { Text, View } from 'react-native'
import Chip from '@/components/ui/Chip'
import type { RoutePoint } from '@/api/plannedTrips'
import type { ThemedColors } from '@/hooks/useTheme'
import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import type { createStyles } from './RouteBuilder.styles'
import type { RouteOrderSuggestionTarget } from './useRouteOrderSuggestion'
import RouteOrderSuggestion from './RouteOrderSuggestion'
import { usedRouteDays } from './routePointDays'
import { dayRouteOrderScope } from './dayRouteOrder'
import { routeOrderAvailability } from './routePointOrder'

export default function DayRouteOrderSuggestion({ route, target, styles, colors }: {
  route: RoutePoint[]; target: RouteOrderSuggestionTarget; styles: ReturnType<typeof createStyles>; colors: ThemedColors
}) {
  const [day, selectDay] = useState<number | null>(null)
  const days = usedRouteDays(route)
  if (!days.length || !['car', 'foot', 'bike'].includes(target.transport)) return null
  const scope = day === null ? null : dayRouteOrderScope(route, day)
  const visible = scope && routeOrderAvailability(scope.points, target.transport) !== 'hidden'
  return <View style={styles.orderSuggestion} testID="day-route-order">
    <Text style={styles.label}>{i18nT('trips:dayOrder.heading')}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {days.map(value => <Chip key={value} selected={day === value}
        label={i18nT('trips:dayExport.day', { day: formatInteger(value) })}
        onPress={() => selectDay(day === value ? null : value)} testID={`day-route-order-select-${value}`}/>)}
    </View>
    {day !== null && !visible && <Text style={styles.hint}>{i18nT('trips:dayOrder.unsupported')}</Text>}
    {visible && scope && <>
      <Text style={styles.hint}>{i18nT('trips:dayOrder.fixed')}</Text>
      <RouteOrderSuggestion
        key={`${day}:${scope.offset}:${scope.points.length}`}
        styles={styles} colors={colors} route={scope.points} dayScoped testIDPrefix="day-route-order"
        target={{ ...target, onReorder: (from, to) => {
          if (from >= 0 && to >= 0 && from < scope.points.length && to < scope.points.length)
            target.onReorder(scope.offset + from, scope.offset + to)
        } }}/>
    </>}
  </View>
}
