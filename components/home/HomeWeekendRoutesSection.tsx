import { StyleSheet, View } from 'react-native'
import { useRouter } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'


import { fetchTravelsOfMonth } from '@/api/map'
import DepartureOriginPicker from '@/components/listTravel/DepartureOriginPicker'
import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatRadiusLabel } from '@/constants/mapConfig'
import { useDepartureOrigin } from '@/hooks/useDepartureOrigin'
import { useThemedColors } from '@/hooks/useTheme'

import HomeGamesSlot from './HomeGamesSlot'
import { HomeInspirationSection } from './HomeInspirationSection'
import { translate as i18nT } from '@/i18n'


const fetchHomeTravelsOfMonth = (options?: { signal?: AbortSignal }) =>
  fetchTravelsOfMonth({ ...options, limit: 6 })

// Keep origin/geocoding out of the eager hero: on web this entire section is
// loaded by the already-reserved deferred weekend slot.
function WeekendDepartureControls() {
  const router = useRouter()
  const origin = useDepartureOrigin()
  const colors = useThemedColors()
  const label = origin
    ? i18nT('map:radiusSummary.origin', { distance: formatRadiusLabel(60), city: origin.name })
    : i18nT('homeStatic:homeHero.radius60DefaultOrigin')

  return (
    <View style={styles.originControls} testID="home-weekend-departure">
      <DepartureOriginPicker />
      <Button
        label={label}
        accessibilityLabel={origin
          ? `${i18nT('homeStatic:components.home.homeHeroContent.karta_do_60_km_23bb7996')} · ${origin.name}`
          : label}
        icon={<Feather name="map" size={16} color={colors.textMuted} />}
        onPress={() => router.push('/map?radius=60')}
        variant="outline"
        size="sm"
        testID="home-weekend-radius-map"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  originControls: {
    width: '100%',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
    marginBottom: DESIGN_TOKENS.spacing.md,
  },
})

export default function HomeWeekendRoutesSection({ enabled = true }: { enabled?: boolean }) {
  return (
    <>
      {/* Remain mounted while the cards load or retry. */}
      <WeekendDepartureControls />
      <HomeInspirationSection
        title={i18nT('home:components.home.HomeWeekendRoutesSection.idei_dlya_blizhayshih_vyhodnyh_7b2221c5')}
        subtitle={i18nT('home:components.home.HomeWeekendRoutesSection.realnye_marshruty_bez_dolgogo_planirovaniya_04e57a57')}
        queryKey="home-travels-of-month"
        fetchFn={fetchHomeTravelsOfMonth}
        enabled={enabled}
      />
      {/* #4283: «Игры в дорогу» стоят сразу после маршрутов на выходные. Рамка живёт в этом
          отложенном чанке, а не в Home.tsx: стартовый чанк главной остаётся байт-в-байт
          прежним. Сама секция — свой ленивый чанк; в приложениях рамка пустая. */}
      <HomeGamesSlot />
    </>
  )
}
