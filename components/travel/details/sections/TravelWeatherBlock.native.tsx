import React from 'react'

import WeatherWidget from '@/components/home/WeatherWidget'
import type { Travel } from '@/types/types'
import { isWebAutomation } from '@/utils/isWebAutomation'
import { TravelWeatherShell } from './TravelWeatherShell'


export const TravelWeatherBlock: React.FC<{
  colors: any
  setWeatherVisible: (value: boolean) => void
  styles: any
  travel: Travel
  weatherVisible: boolean
}> = ({ colors, setWeatherVisible, styles, travel, weatherVisible }) => {
  const weatherPoints = React.useMemo(
    () =>
      (travel.travelAddress ?? [])
        .map((item) => {
          if (typeof item === 'string') return { coord: item.trim() }
          const p = item as any
          const coord =
            (typeof p?.coord === 'string' && p.coord) ||
            (typeof p?.coords === 'string' && p.coords) ||
            (p?.lat != null && p?.lng != null ? `${p.lat},${p.lng}` : '')
          return { coord: String(coord).trim(), address: p?.address ?? p?.name }
        })
        .filter((p) => p.coord.length > 0),
    [travel.travelAddress],
  )
  if (weatherPoints.length <= 0 || isWebAutomation) return null

  return (
    <TravelWeatherShell colors={colors} styles={styles} weatherVisible={weatherVisible} setWeatherVisible={setWeatherVisible}>
      {weatherVisible ? <WeatherWidget points={weatherPoints} countryName={travel.countryName} /> : null}
    </TravelWeatherShell>
  )
}

export default React.memo(TravelWeatherBlock)
