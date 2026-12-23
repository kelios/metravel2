/**
 * MapMobileRadiusPopover — compact radius picker shown under the ◎ Радиус icon.
 *
 * Reuses the SAME data source as FiltersPanelRadiusSection: radius options from
 * `filters.radius`, the current value from `filterValue.radius`, and applies the
 * change through the same `onFilterChange('radius', id)` callback. No duplicated
 * radius logic — only a compact presentation.
 *
 * Tapping a value applies it immediately (badge updates) and closes the popover.
 */
import React, { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { formatRadiusLabel, resolveMapRadiusKm } from '@/constants/mapConfig'
import { MapRadiusSummary } from '@/components/MapPage/MapRadiusSummary'
import type { ThemedColors } from '@/hooks/useTheme'
import Button from '@/components/ui/Button'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { globalFocusStyles } from '@/styles/globalFocus'
import { MAX_MAP_URL_RADIUS_KM, parseMapRadiusInput } from '@/utils/mapRadiusInput'

import { MapMobilePopover } from './MapMobilePopover'

interface RadiusOption {
  id: string
  name: string
}

interface MapMobileRadiusPopoverProps {
  colors: ThemedColors
  top: number
  /** Optional right offset (desktop anchors under the radius FAB). */
  right?: number
  minWidth?: number
  maxWidth?: number
  options: ReadonlyArray<RadiusOption>
  currentValue: string
  summary?: string
  onSelect: (id: string) => void
  onRequestClose: () => void
  /** Card height cap down to the dock (desktop branch, #2243-III); the list scrolls. */
  maxHeight?: number
}

const MapMobileRadiusPopoverInner: React.FC<MapMobileRadiusPopoverProps> = ({
  colors,
  top,
  right,
  minWidth = 176,
  maxWidth = 240,
  options,
  currentValue,
  summary,
  onSelect,
  onRequestClose,
  maxHeight,
}) => {
  const resolvedRadius = resolveMapRadiusKm(currentValue)
  const [customInput, setCustomInput] = useState(String(resolvedRadius))
  const [customError, setCustomError] = useState(false)
  const rangeLabel = i18nT('map:customRadius.range', { min: formatInteger(1), max: formatInteger(MAX_MAP_URL_RADIUS_KM) })
  const applyCustom = () => {
    const radius = parseMapRadiusInput(customInput.trim())
    if (radius === null) { setCustomError(true); return }
    onSelect(radius)
    onRequestClose()
  }

  // Mirror FiltersPanelRadiusSection: ensure the active value is present even if
  // it is not part of the preset list, and keep options numerically sorted.
  const radiusOptions = useMemo(() => {
    const base = (Array.isArray(options) ? options : []).filter((option) => option?.id)
    if (!base.some((option) => resolveMapRadiusKm(option.id) === resolvedRadius)) {
      // A positive sub-kilometre input queries 0 km. Selecting "0" itself
      // would instead restore the default, so retain the original input then.
      const id = resolvedRadius === 0 ? currentValue.trim() : String(resolvedRadius)
      base.push({ id, name: id })
    }
    return base.sort((a, b) => resolveMapRadiusKm(a.id) - resolveMapRadiusKm(b.id))
  }, [options, currentValue, resolvedRadius])

  return (
    <MapMobilePopover
      colors={colors}
      top={top}
      right={right}
      minWidth={minWidth}
      maxWidth={maxWidth}
      maxHeight={maxHeight}
      onRequestClose={onRequestClose}
      testID="map-mobile-radius-popover"
    >
      <ScrollView
        style={styles.scroll}
        bounces={false}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {/* Сводка «N км · город» и вход в выбор старта живут здесь, а не
            отдельным ярусом под рядом карты: ряд — одна строка. */}
        {summary && (
          <MapRadiusSummary
            label={summary}
            colors={colors}
            style={styles.summary}
            numberOfLines={2}
            onBeforeChooseOrigin={onRequestClose}
          />
        )}
        <View style={styles.custom} testID="map-custom-radius">
          <Text style={{ color: colors.text }}>{i18nT('map:customRadius.title')}</Text>
          <TextInput value={customInput} onChangeText={value => { setCustomInput(value); setCustomError(false) }}
            keyboardType="number-pad" returnKeyType="done" onSubmitEditing={applyCustom}
            accessibilityLabel={i18nT('map:customRadius.title')} accessibilityHint={rangeLabel}
            style={[globalFocusStyles.focusable, styles.customInput, { color: colors.text, borderColor: customError ? colors.danger : colors.border }]}
            testID="map-custom-radius-input" />
          <Text style={{ color: customError ? colors.danger : colors.textMuted }} accessibilityLiveRegion="polite">
            {customError ? i18nT('map:customRadius.invalid', { min: formatInteger(1), max: formatInteger(MAX_MAP_URL_RADIUS_KM) }) : rangeLabel}
          </Text>
          <Button size="sm" label={i18nT('map:customRadius.apply')} onPress={applyCustom} testID="map-custom-radius-apply" />
        </View>
        <View accessibilityRole="radiogroup" testID="map-mobile-radius-options">
          {radiusOptions.map((option) => {
            const radius = resolveMapRadiusKm(option.id)
            const selected = radius === resolvedRadius
            const label = formatRadiusLabel(radius)
            return (
              <Pressable
                key={String(option.id)}
                testID={`map-mobile-radius-option-${option.id}`}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                onPress={() => {
                  onSelect(String(option.id))
                  onRequestClose()
                }}
                style={({ pressed }) => [
                  styles.row,
                  selected && { backgroundColor: colors.primarySoft },
                  pressed && !selected && { backgroundColor: colors.surfaceMuted },
                ]}
              >
                <Text
                  style={[
                    styles.rowText,
                    { color: selected ? colors.primaryText : colors.text },
                    selected && styles.rowTextSelected,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </ScrollView>
    </MapMobilePopover>
  )
}

const styles = StyleSheet.create({
  // Shrinks under the card's `maxHeight` (desktop branch above the dock).
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  summary: {
    marginBottom: 4,
  },
  custom: { gap: 6, padding: 8, marginBottom: 8 },
  customInput: { minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10 },
  row: {
    minHeight: 44,
    minWidth: 144,
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  rowText: {
    fontSize: 15,
    lineHeight: 18,
  },
  rowTextSelected: {
    fontWeight: '700',
  },
})

export const MapMobileRadiusPopover = React.memo(MapMobileRadiusPopoverInner)
