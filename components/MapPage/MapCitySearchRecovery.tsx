import React from 'react'
import { Text, View, type StyleProp, type TextStyle } from 'react-native'
import Chip from '@/components/ui/Chip'
import Button from '@/components/ui/Button'
import { useMapCitySearch } from '@/hooks/map/useMapCitySearch'
import { translate as i18nT } from '@/i18n'
import { openExternalUrl } from '@/utils/externalLinks'
import type { MapCitySelection } from '@/types/mapUi'
import { addressSearchFailureText } from './addressSearchPresentation'

export default function MapCitySearchRecovery({ query, enabled, onSelect, onSearchStarted, hintStyle }: {
  query: string
  enabled: boolean
  onSelect: (city: MapCitySelection) => void
  onSearchStarted?: () => void
  hintStyle?: StyleProp<TextStyle>
}) {
  const citySearch = useMapCitySearch({ query, enabled, onSelect })
  const runLookup = (action: () => boolean) => {
    if (action()) onSearchStarted?.()
  }
  if (!citySearch.status) return null
  return (
    <View testID="map-city-search-recovery">
      {citySearch.status === 'idle' && (
        <Button testID="map-city-search-start" label={i18nT('map:placeSearch.cityLookup')} variant="outline" size="sm" onPress={() => runLookup(citySearch.request)} disabled={citySearch.coolingDown} />
      )}
      {citySearch.status === 'pending' && (
        <Text style={hintStyle} accessibilityLiveRegion="polite">{i18nT('map:placeSearch.cityPending')}</Text>
      )}
      {citySearch.status === 'error' && (
        <>
          {/* #4449: лимит шлюза называется прямо, а не «город не найден». */}
          <Text style={hintStyle} accessibilityLiveRegion="polite">
            {citySearch.failure === 'limited' ? addressSearchFailureText('limited') : i18nT('map:placeSearch.cityError')}
          </Text>
          <Chip testID="map-city-search-retry" label={i18nT('map:placeSearch.cityRetry')} onPress={() => runLookup(citySearch.retry)} disabled={citySearch.coolingDown} />
        </>
      )}
      {citySearch.status === 'settled' && citySearch.results.length === 0 && (
        <Text testID="map-city-search-empty" style={hintStyle} accessibilityLiveRegion="polite">
          {i18nT('map:placeSearch.cityEmpty')}
        </Text>
      )}
      {citySearch.results.map((city, index) => (
        <Button
          key={city.id}
          testID={`map-city-search-result-${index}`}
          label={i18nT('map:placeSearch.citySelect', { city: city.label })}
          variant="outline"
          size="sm"
          onPress={() => citySearch.select(city)}
        />
      ))}
      {citySearch.results.length > 0 && (
        <Button testID="map-city-search-credit" label={i18nT('map:placeSearch.citySource')} variant="ghost" size="sm" onPress={() => { void openExternalUrl('https://www.openstreetmap.org/copyright') }} />
      )}
    </View>
  )
}
