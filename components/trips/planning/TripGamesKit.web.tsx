// components/trips/planning/TripGamesKit.web.tsx
// «Набор в дорогу» во вкладке «Ещё» планировщика (#4282, макет
// `docs/design/games-in-trip.md` → 3.3): игры и раскраски по точкам маршрута плюс общие игры
// для дороги, выбор «кто едет», снятие лишнего, итог и пункт в чек-лист снаряжения.
//
// Источник — общий блок занятий (`useSlotActivities`, место `trip_kit`): контекст `trip`
// бэкенд раскрывает в статьи маршрута, их точки, места и страну; читается с сессией.
// Выдуманных пунктов нет: что не пришло из каталога, того нет в наборе.
import { lazy, memo, Suspense, useCallback, useMemo, type ComponentType } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { PlannedTrip } from '@/api/plannedTrips'
import type { TripKitChecklistActionProps } from '@/components/trips/planning/TripKitChecklistAction'
import type { GameActivity } from '@/components/games/gameActivity'
import { gameActivityTitle } from '@/components/games/gameActivityText'
import { ActivityRow, SlotCatalogLink } from '@/components/games/slot/ActivitySlotRow'
import { slotTarget } from '@/components/games/slot/slotPlacement'
import { buildTripKit, TRIP_KIT_COMPANIES, tripKitKey, type TripKitCompany } from '@/components/games/slot/tripKitRules'
import { useSlotActivities, type ActivitySlotContext } from '@/components/games/slot/useSlotActivities'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import { Body, Heading } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { formatInteger, translate as i18nT, translatePlural } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useTripGamesKitChoice, useTripGamesKitStore } from '@/stores/tripGamesKitStore'
import { trackGameSlotClick, trackGameSlotImpression, type GameSlotRef } from '@/utils/gameAnalytics'

// Кнопка «в чек-лист» живёт в чанке чек-листа снаряжения (он уже загружен на этой вкладке):
// API чек-листа не уходит в модуль встроек игр и не выделяется в общую группу сборки.
// Сбой загрузки убирает только кнопку, не набор.
const EmptyTripKitChecklistAction = (_props: TripKitChecklistActionProps) => null
const TripKitChecklistAction = lazy<ComponentType<TripKitChecklistActionProps>>(() => Promise.resolve(import('@/components/trips/planning/TripGearChecklist'))
  .then((m) => ({ default: m.TripKitChecklistAction }), () => ({ default: EmptyTripKitChecklistAction })))

const COMPANY_KEYS: Record<TripKitCompany, string> = {
  kids: 'gamesStatic:kitWhoKids',
  couple: 'gamesStatic:kitWhoCouple',
  friends: 'gamesStatic:kitWhoFriends',
}

function TripGamesKit({ trip }: { trip: PlannedTrip }) {
  useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const tripKey = String(trip.id)
  const target = useMemo(() => slotTarget('trip', trip.id), [trip.id])
  const context = useMemo<ActivitySlotContext | null>(() => (target ? { kind: 'target', target } : null), [target])

  if (!context || !target) return null
  return <TripGamesKitBody tripKey={tripKey} trip={trip} context={context} styles={styles} />
}

function TripGamesKitBody({ tripKey, trip, context, styles }: {
  tripKey: string
  trip: PlannedTrip
  context: ActivitySlotContext
  styles: ReturnType<typeof createStyles>
}) {
  const result = useSlotActivities(context, 'trip_kit')
  const { company, removed } = useTripGamesKitChoice(tripKey)
  const setCompany = useTripGamesKitStore((state) => state.setCompany)
  const toggleRemoved = useTripGamesKitStore((state) => state.toggleRemoved)
  const activities = result.status === 'ready' ? result.activities : null
  const kit = useMemo(() => buildTripKit(activities ?? [], { company, removed }), [activities, company, removed])
  const unavailable = result.status === 'ready' && (result.failed || !kit.available)

  const listed = useMemo(() => [...kit.route, ...kit.universal], [kit])
  const hasPrintableColoring = listed.some(activity => activity.kind === 'coloring' && Boolean(activity.printUrl) && !removed.includes(tripKitKey(activity)))
  const kinds = useMemo(() => [...new Set(listed.map((activity) => activity.kind))], [listed])
  const slot = useMemo<GameSlotRef>(() => ({
    placement: 'trip_kit',
    contextType: 'trip',
    contextId: tripKey,
    activitiesCount: listed.length,
    kinds,
  }), [tripKey, listed.length, kinds])
  // Показ засчитывается по набору с занятиями: пока выбор «кто едет» оставляет набор пустым,
  // наблюдатель не взведён, и смена выбора ещё засчитает показ.
  const impression = useTrackedImpression(
    `trip_kit:trip:${tripKey}`,
    useCallback(() => trackGameSlotImpression(slot), [slot]),
  )

  // Пока занятия читаются — ничего; тихий контекст (в маршруте мемориал) — набора нет вовсе.
  if (result.status === 'pending' || result.quiet) return null

  const catalogLink = (
    <SlotCatalogLink
      onPress={() => trackGameSlotClick(slot, { activityId: '', kind: 'catalog', position: listed.length + 1 })}
      testID="trip-games-kit-catalog"
    />
  )

  const header = (
    <View style={styles.header}>
      <Heading level={3}>{i18nT('gamesStatic:kitTitle')}</Heading>
      {!unavailable ? <Body variant="small" muted>{i18nT('gamesStatic:kitLead')}</Body> : null}
    </View>
  )

  if (unavailable) {
    return (
      <View style={styles.section} testID="trip-games-kit" role="region" accessibilityLabel={i18nT('gamesStatic:kitTitle')}>
        {header}
        <Body testID="trip-games-kit-unavailable">{i18nT('gamesStatic:kitUnavailable')}</Body>
        {catalogLink}
      </View>
    )
  }

  const renderRow = (activity: GameActivity, position: number) => {
    const key = tripKitKey(activity)
    const isRemoved = removed.includes(key)
    const title = gameActivityTitle(activity).text
    return (
      <View key={key} style={isRemoved ? styles.removed : undefined} testID={`trip-games-kit-item-${activity.id}`}>
        <ActivityRow
          activity={activity}
          context={context}
          entry="slot"
          onClick={() => trackGameSlotClick(slot, { activityId: activity.id, kind: activity.kind, position })}
          aside={(
            <Button
              label={i18nT(isRemoved ? 'gamesStatic:kitReturn' : 'gamesStatic:kitRemove')}
              accessibilityLabel={i18nT(isRemoved ? 'gamesStatic:kitReturnA11y' : 'gamesStatic:kitRemoveA11y', { title })}
              variant="ghost"
              size="sm"
              onPress={() => toggleRemoved(tripKey, key)}
              testID={`trip-games-kit-toggle-${activity.id}`}
            />
          )}
        />
      </View>
    )
  }

  return (
    <View
      ref={listed.length > 0 ? impression.ref : undefined}
      onLayout={listed.length > 0 ? impression.onLayout : undefined}
      style={styles.section}
      testID="trip-games-kit"
      role="region"
      accessibilityLabel={i18nT('gamesStatic:kitTitle')}
    >
      {header}

      <View style={styles.companyRow} role="group" accessibilityLabel={i18nT('gamesStatic:kitWho')}>
        <Text style={styles.companyLabel}>{i18nT('gamesStatic:kitWho')}</Text>
        {TRIP_KIT_COMPANIES.map((value) => (
          <Chip
            key={value}
            label={i18nT(COMPANY_KEYS[value])}
            selected={company === value}
            onPress={() => setCompany(tripKey, company === value ? null : value)}
            webPressableProps={{ accessibilityRole: 'button', 'aria-pressed': company === value }}
            testID={`trip-games-kit-company-${value}`}
          />
        ))}
      </View>

      {!kit.hasRouteMatches ? (
        <Body variant="small" muted testID="trip-games-kit-no-route">{i18nT('gamesStatic:kitNoRoute')}</Body>
      ) : null}

      {kit.route.length > 0 ? (
        <View style={styles.group} testID="trip-games-kit-route">
          <Heading level={4}>{i18nT('gamesStatic:kitRouteHeading')}</Heading>
          {kit.route.map((activity, index) => renderRow(activity, index + 1))}
        </View>
      ) : null}

      {kit.universal.length > 0 ? (
        <View style={styles.group} testID="trip-games-kit-universal">
          <Heading level={4}>{i18nT('gamesStatic:kitUniversalHeading')}</Heading>
          {kit.universal.map((activity, index) => renderRow(activity, kit.route.length + index + 1))}
        </View>
      ) : null}

      {listed.length === 0 ? (
        <Body variant="small" muted testID="trip-games-kit-nothing-fits">{i18nT('gamesStatic:kitNothingFits')}</Body>
      ) : (
        <Text style={styles.totals} testID="trip-games-kit-totals">
          {[
            translatePlural('gamesStatic:kitTotalActivities', kit.totals.activities, { value1: formatInteger(kit.totals.activities) }),
            translatePlural('gamesStatic:kitTotalSheets', kit.totals.sheets, { value1: formatInteger(kit.totals.sheets) }),
          ].join(' · ')}
        </Text>
      )}

      {kit.totals.sheets > 0 ? (
        <Suspense fallback={null}>
          <TripKitChecklistAction key={`${trip.id}:${hasPrintableColoring}`} trip={trip} hasPrintableColoring={hasPrintableColoring} />
        </Suspense>
      ) : null}

      {catalogLink}
    </View>
  )
}

const createStyles = (colors: ThemedColors) => StyleSheet.create({
  section: {
    gap: DESIGN_TOKENS.spacing.md,
    marginTop: DESIGN_TOKENS.spacing.lg,
    padding: DESIGN_TOKENS.spacing.md,
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.lg,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  header: { gap: 2 },
  companyRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xs },
  companyLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text, marginRight: DESIGN_TOKENS.spacing.xs },
  group: { gap: DESIGN_TOKENS.spacing.sm },
  removed: { opacity: 0.55 },
  totals: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text },
})

export default memo(TripGamesKit)
