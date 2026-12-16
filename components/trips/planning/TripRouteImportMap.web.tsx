import React, { Suspense } from 'react'
import { Text } from 'react-native'

import { safeLazy } from '@/components/layout/safeLazy'
import { SkeletonLoader } from '@/components/ui/SkeletonLoader'
import { useTranslation } from '@/i18n/LocaleProvider'

function MapUnavailable() {
  const { t } = useTranslation()
  return <Text accessibilityRole="alert">{t('map:components.MapPage.MapScreenParts.MapScreenError.ne_udalos_zagruzit_kartu_989682c9')}</Text>
}

// The planner has its own map. Load this second one only for a parsed file.
const PreviewMap = safeLazy(
  () => Promise.resolve(import('@/components/MapPage/TravelMap')).then(({ TravelMap }) => ({ default: TravelMap })),
  'TripRouteImportMap',
  { retries: 1, fallback: MapUnavailable },
)

export default function TripRouteImportMap(props: React.ComponentProps<typeof PreviewMap>) {
  return (
    <Suspense fallback={<SkeletonLoader height={props.height} />}>
      <PreviewMap {...props} />
    </Suspense>
  )
}
