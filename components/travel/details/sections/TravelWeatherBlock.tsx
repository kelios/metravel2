import React, { Suspense } from 'react'
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import ErrorBoundary from '@/components/ui/ErrorBoundary'
import type { Travel } from '@/types/types'
import { isWebAutomation } from '@/utils/isWebAutomation'
import { parseCoordinateString } from '@/utils/coordinates'
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'


const WeatherWidget = React.lazy(() => import('@/components/home/WeatherWidget'))

// WeatherWidget ждёт { coord: 'lat,lng', address }. API детали отдаёт точки как
// { coord, address } (так же читает PointList), но типы/некоторые источники дают
// { coords, name } или { lat, lng }. Поддерживаем все три, иначе виджет получает
// пустой coord и рендерит null (#579).
export const toWeatherPoints = (
  travelAddress: Travel['travelAddress'],
): { coord: string; address?: string }[] =>
  (travelAddress ?? []).flatMap((point) => {
    const row = point && typeof point === 'object' ? point : undefined
    const rawCoord = typeof point === 'string' ? point
      : row && 'coord' in row && typeof row.coord === 'string' && row.coord.trim() ? row.coord
      : row?.coords || (row?.lat != null && row?.lng != null ? `${row.lat},${row.lng}` : '')
    const position = typeof rawCoord === 'string' ? parseCoordinateString(rawCoord) : null
    if (!position) return []
    const address = row && 'address' in row && typeof row.address === 'string' ? row.address.trim() : ''
    const name = typeof row?.name === 'string' ? row.name.trim() : ''
    return [{ coord: `${position.lat},${position.lng}`, address: address || name || undefined }]
  })

const WEATHER_PLACEHOLDER_STYLE = {
  minHeight: 120,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
}

const WeatherErrorFallback: React.FC<{ colors: any; onRetry: () => void }> = ({ colors, onRetry }) => (
  <View style={{ minHeight: 120, justifyContent: 'center', gap: DESIGN_TOKENS.spacing.sm, marginTop: DESIGN_TOKENS.spacing.sm } as any}>
    <Text style={{ color: colors.textMuted, fontSize: DESIGN_TOKENS.typography.sizes.sm } as any}>
      {i18nT('travel:components.travel.details.sections.TravelWeatherBlock.ne_udalos_zagruzit_pogodu_28c03dd5')}</Text>
    <Pressable
      onPress={onRetry}
      accessibilityRole="button"
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.povtorit_zagruzku_pogody_6dea5a7f')}
      style={({ pressed }) => [{
        flexDirection: 'row',
        alignItems: 'center',
        gap: DESIGN_TOKENS.spacing.xs,
        minHeight: 44,
        alignSelf: 'flex-start',
        borderRadius: DESIGN_TOKENS.radii.md,
        paddingHorizontal: DESIGN_TOKENS.spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: pressed ? 0.85 : 1,
      } as any]}
    >
      <Feather name="refresh-cw" size={16} color={colors.text} />
      <Text style={{ color: colors.text, fontWeight: '600', fontSize: DESIGN_TOKENS.typography.sizes.sm } as any}>
        {i18nT('travel:components.travel.details.sections.TravelWeatherBlock.povtorit_5e33f7a9')}</Text>
    </Pressable>
  </View>
)

export const TravelWeatherBlock: React.FC<{
  colors: any
  setWeatherVisible: (value: boolean) => void
  styles: any
  travel: Travel
  weatherVisible: boolean
}> = ({ colors, setWeatherVisible, styles, travel, weatherVisible }) => {
  const { t } = useTranslation()
  const [retryKey, setRetryKey] = React.useState(0)
  const [selection, setSelection] = React.useState<{ travelId: Travel['id']; index: number }>()
  const weatherPoints = React.useMemo(() => toWeatherPoints(travel.travelAddress), [travel.travelAddress])
  const selectedIndex = selection?.travelId === travel.id ? selection.index : 0
  const activeIndex = weatherPoints[selectedIndex] ? selectedIndex : 0
  const selectedPoint = weatherPoints[activeIndex]
  const selectedPoints = React.useMemo(() => selectedPoint ? [selectedPoint] : [], [selectedPoint])
  if (!selectedPoint || isWebAutomation) return null

  return (
    <View
      accessibilityRole={Platform.OS === 'web' ? ('region' as any) : 'none'}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pogoda_853f5c3c')}
      style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
    >
      <Text
        style={styles.sectionHeaderText}
        accessibilityRole={Platform.OS === 'web' ? ('heading' as any) : undefined}
        aria-level={2 as any}
      >{i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pogoda_853f5c3c')}</Text>
      <Text style={styles.sectionSubtitle}>{i18nT('travel:components.travel.details.sections.TravelWeatherBlock.prognoz_po_tochkam_marshruta_53153181')}</Text>
      {!weatherVisible ? (
        <Pressable
          onPress={() => setWeatherVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pokazat_pogodu_po_tochkam_marshruta_295a8bca')}
          style={({ pressed }) => [{
            flexDirection: 'row',
            alignItems: 'center',
            gap: DESIGN_TOKENS.spacing.xs,
            minHeight: 44,
            borderRadius: DESIGN_TOKENS.radii.md,
            paddingHorizontal: DESIGN_TOKENS.spacing.md,
            paddingVertical: DESIGN_TOKENS.spacing.sm,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pressed ? 0.85 : 1,
            alignSelf: 'flex-start',
            marginTop: DESIGN_TOKENS.spacing.sm,
          } as any]}
        >
          <Feather name="cloud" size={16} color={colors.text} />
          <Text style={{ color: colors.text, fontWeight: '600', fontSize: DESIGN_TOKENS.typography.sizes.sm } as any}>
            {i18nT('travel:components.travel.details.sections.TravelWeatherBlock.pokazat_pogodu_0db4f2e2')}</Text>
        </Pressable>
      ) : (
        <View style={{ marginTop: DESIGN_TOKENS.spacing.sm }}>
          {Platform.OS === 'web' && weatherPoints.length > 1 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: DESIGN_TOKENS.spacing.xs, color: colors.text }}>
              {t('sharedStatic:travelWeather.choosePoint')}
              <select
                value={activeIndex}
                onChange={(event) => setSelection({ travelId: travel.id, index: Number(event.currentTarget.value) })}
                style={{
                  minHeight: DESIGN_TOKENS.touchTarget.minHeight,
                  maxWidth: '100%',
                  paddingInline: DESIGN_TOKENS.spacing.sm,
                  borderRadius: DESIGN_TOKENS.radii.md,
                  borderColor: colors.border,
                  color: colors.text,
                  backgroundColor: colors.surface,
                }}
              >
                {weatherPoints.map((point, index) => (
                  <option value={index} key={`${point.coord}:${index}`}>
                    {point.address || t('sharedStatic:travelWeather.pointNumber', { number: index + 1 })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ErrorBoundary
            key={`${travel.id}:${activeIndex}:${retryKey}`}
            fallback={
              <WeatherErrorFallback colors={colors} onRetry={() => setRetryKey((k) => k + 1)} />
            }
          >
            <Suspense
              fallback={
                <View style={WEATHER_PLACEHOLDER_STYLE}>
                  <ActivityIndicator size="small" accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelWeatherBlock.zagruzka_pogody_40fbc4c5')} />
                </View>
              }
            >
              <WeatherWidget
                // Existing index keys cover selection changes; coordinate changes at
                // the same index must also discard the previous forecast immediately.
                key={selectedPoint.coord}
                points={selectedPoints}
                countryName={travel.countryName}
                routeForecast={{ kind: 'selected', pointNumber: activeIndex + 1 }}
              />
            </Suspense>
          </ErrorBoundary>
        </View>
      )}
    </View>
  )
}

export default React.memo(TravelWeatherBlock)
