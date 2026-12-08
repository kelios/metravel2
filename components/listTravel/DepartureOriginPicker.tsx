import React, { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, TextInput, View, type ViewInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useDepartureOrigin } from '@/hooks/useDepartureOrigin'
import { useMapCitySearch } from '@/hooks/map/useMapCitySearch'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import type { MapCitySearchResult } from '@/types/mapUi'
import { departureOriginNameFromLabel } from '@/utils/departureOrigin'
import { openExternalUrl } from '@/utils/externalLinks'
import { recoverWebFocus } from '@/utils/webFocusRecovery'
import { SearchCatalogPageContext } from './searchCatalogPageContext'

const NOOP = () => {}

/**
 * #3567: «Откуда едем?» — один выбор для каталога и карты. Город — точка отсчёта расстояний на
 * карточках, сортировки «Ближе…» и центр радиуса карты; по месту он ничего не
 * фильтрует.
 * Свёрнутая строка сохраняет минимальную высоту и переносит действия, если
 * выбранный город и кнопки не помещаются по ширине.
 */
type DepartureOriginPickerProps = {
  /**
   * Свой обработчик выбора (карта: город → центр радиуса, снять текст «Что
   * ищем», перевести вид). Без него выбор просто становится текущим городом.
   */
  onChoose?: (city: MapCitySearchResult) => void
  openRequested?: boolean
  onOpenRequestHandled?: () => void
}

function DepartureOriginPicker({ onChoose, openRequested, onOpenRequestHandled }: DepartureOriginPickerProps = {}) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const origin = useDepartureOrigin()
  const catalogPage = useContext(SearchCatalogPageContext)
  const setOrigin = useDepartureOriginStore((state) => state.setOrigin)
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const editorTrigger = useRef<ViewInstance>(null)
  const citySearch = useMapCitySearch({ query, enabled: editing, onSelect: NOOP })

  useEffect(() => {
    if (!openRequested) return
    setEditing(true)
    onOpenRequestHandled?.()
  }, [openRequested, onOpenRequestHandled])

  const close = useCallback(() => {
    setEditing(false)
    setQuery('')
    if (Platform.OS === 'web') {
      requestAnimationFrame(() => { recoverWebFocus(editorTrigger.current) })
    }
  }, [])

  const choose = useCallback(
    (city: MapCitySearchResult) => {
      if (onChoose) onChoose(city)
      else {
        catalogPage?.dismiss()
        setOrigin({ name: departureOriginNameFromLabel(city.label), lat: city.lat, lng: city.lng })
      }
      close()
    },
    [catalogPage, close, onChoose, setOrigin],
  )

  const clearOrigin = useCallback(() => {
    catalogPage?.dismiss()
    setOrigin(null)
  }, [catalogPage, setOrigin])

  const label = i18nT('travel:components.listTravel.DepartureOriginPicker.label')
  if (!editing) {
    return (
      <View style={styles.row} testID="departure-origin-picker">
        <Feather name="navigation" size={14} color={colors.textMuted} />
        <Text style={styles.label}>{label}</Text>
        {origin ? (
          <>
            <Text style={styles.city} numberOfLines={1} testID="departure-origin-name">{origin.name}</Text>
            <Button ref={editorTrigger} testID="departure-origin-change" label={i18nT('travel:components.listTravel.DepartureOriginPicker.change')} variant="ghost" size="sm" onPress={() => setEditing(true)} />
            <Button testID="departure-origin-clear" label={i18nT('travel:components.listTravel.DepartureOriginPicker.clear')} variant="ghost" size="sm" onPress={clearOrigin} />
          </>
        ) : (
          <Button ref={editorTrigger} testID="departure-origin-choose" label={i18nT('travel:components.listTravel.DepartureOriginPicker.choose')} variant="ghost" size="sm" onPress={() => setEditing(true)} />
        )}
      </View>
    )
  }

  const canSearch = query.trim().length >= 3
  const placeholder = i18nT('travel:components.listTravel.DepartureOriginPicker.placeholder')
  return (
    <View style={styles.panel} testID="departure-origin-editor">
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          testID="departure-origin-input"
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={placeholder}
          autoFocus
          returnKeyType="search"
          onSubmitEditing={canSearch ? citySearch.request : undefined}
        />
        <Button
          testID="departure-origin-search"
          label={i18nT('travel:components.listTravel.DepartureOriginPicker.search')}
          variant="outline"
          size="sm"
          onPress={citySearch.request}
          disabled={!canSearch || citySearch.coolingDown || citySearch.status === 'pending'}
        />
        <Button testID="departure-origin-cancel" label={i18nT('travel:components.listTravel.DepartureOriginPicker.cancel')} variant="ghost" size="sm" onPress={close} />
      </View>
      {citySearch.status === 'pending' ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">{i18nT('travel:components.listTravel.DepartureOriginPicker.pending')}</Text>
      ) : null}
      {citySearch.status === 'error' ? (
        <View style={styles.inputRow}>
          <Text style={styles.hint} accessibilityLiveRegion="polite">{i18nT('travel:components.listTravel.DepartureOriginPicker.error')}</Text>
          <Button testID="departure-origin-retry" label={i18nT('travel:components.listTravel.DepartureOriginPicker.retry')} variant="ghost" size="sm" onPress={citySearch.retry} disabled={citySearch.coolingDown} />
        </View>
      ) : null}
      {citySearch.status === 'settled' && citySearch.results.length === 0 ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">{i18nT('travel:components.listTravel.DepartureOriginPicker.empty')}</Text>
      ) : null}
      {citySearch.results.length > 0 ? (
        <View style={styles.results}>
          {citySearch.results.map((city, index) => (
            <Button
              key={city.id}
              testID={`departure-origin-result-${index}`}
              label={city.label}
              variant="outline"
              size="sm"
              onPress={() => choose(city)}
            />
          ))}
          <Button
            testID="departure-origin-credit"
            label={i18nT('map:placeSearch.citySource')}
            variant="ghost"
            size="sm"
            onPress={() => {
              void openExternalUrl('https://www.openstreetmap.org/copyright')
            }}
          />
        </View>
      ) : null}
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
      minHeight: 44,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    },
    panel: {
      gap: DESIGN_TOKENS.spacing.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.xs,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
    },
    label: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
    },
    city: {
      color: colors.text,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: DESIGN_TOKENS.typography.weights.semibold,
      flexShrink: 1,
      maxWidth: '100%',
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    input: {
      flexGrow: 1,
      flexBasis: 180,
      minHeight: 40,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: DESIGN_TOKENS.radii.sm,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      color: colors.text,
      backgroundColor: colors.surface,
    },
    hint: {
      color: colors.textMuted,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
    },
    results: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
  })

export default memo(DepartureOriginPicker)
