// components/trips/planning/TripKitChecklistAction.tsx
// Пункт «Распечатать раскраски, взять карандаши» из «Набора в дорогу» (#4282) в чек-лист
// снаряжения. Живёт в чанке чек-листа (`TripGearChecklist` его реэкспортирует): API
// чек-листа (`useTripGearApi`) остаётся в одном файле сборки, а набор из модуля встроек игр
// берёт кнопку ленивым импортом уже загруженного на той же вкладке чанка — без общей группы
// и без лишнего файла сборки.
import Feather from '@expo/vector-icons/Feather'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { PlannedTrip } from '@/api/plannedTrips'
import { isDefinitiveGearDenial } from '@/api/plannedTripsGear'
import Button from '@/components/ui/Button'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useAddTripGearItem, useTripGear } from '@/hooks/useTripGearApi'
import { useTripGearAccess } from '@/hooks/useTripGearAccess'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

/**
 * Кнопка — только по нажатию и только у владельца: писать в чек-лист может он один (#1839).
 * Пункт уже есть — кнопки нет, вместо неё пометка.
 */
export type TripKitChecklistActionProps = { trip: PlannedTrip; hasPrintableColoring: boolean }

export default function TripKitChecklistAction({ trip, hasPrintableColoring }: TripKitChecklistActionProps) {
  const access = useTripGearAccess(trip)
  return <TripKitChecklistContent key={access.scope?.cacheKey ?? 'denied'} trip={trip} hasPrintableColoring={hasPrintableColoring} {...access} />
}

function TripKitChecklistContent({ trip, hasPrintableColoring, canWrite, scope }: {
  trip: PlannedTrip; hasPrintableColoring: boolean
} & ReturnType<typeof useTripGearAccess>) {
  const colors = useThemedColors()
  const gear = useTripGear(trip.id, canWrite, scope)
  const addItem = useAddTripGearItem()
  const [failed, setFailed] = useState(false)
  const addingRef = useRef(false)
  if (!canWrite || !scope?.isCurrent() || gear.isError || isDefinitiveGearDenial(addItem.error) || !gear.data) return null

  const item = i18nT(hasPrintableColoring ? 'gamesStatic:kitChecklistItem' : 'gamesStatic:kitChecklistPrintMaterials')
  const added = gear.data.some((entry) => entry.title.trim().toLocaleLowerCase() === item.toLocaleLowerCase())
  if (added) {
    return <Body variant="small" muted testID="trip-games-kit-checklist-added">{i18nT('gamesStatic:kitAddedToChecklist', { item })}</Body>
  }
  return (
    <View style={styles.group}>
      <Button
        label={i18nT('gamesStatic:kitAddToChecklist', { item })}
        variant="outline"
        size="md"
        loading={addItem.isPending}
        disabled={addItem.isPending}
        icon={<Feather name="check-square" size={16} color={colors.primaryText} />}
        onPress={() => {
          if (!scope.isCurrent() || addingRef.current || addItem.isPending || added) return
          addingRef.current = true
          setFailed(false)
          addItem.mutate({ tripId: trip.id, title: item, category: 'other', scope }, {
            onError: error => {
              if (isDefinitiveGearDenial(error)) { scope.retireAccess?.(); return }
              if (scope.isCurrent()) setFailed(true)
            },
            onSettled: () => { addingRef.current = false },
          })
        }}
        testID="trip-games-kit-add-checklist"
      />
      {failed ? <Body variant="small" testID="trip-games-kit-checklist-error">{i18nT('gamesStatic:kitAddError')}</Body> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: DESIGN_TOKENS.spacing.sm },
})
