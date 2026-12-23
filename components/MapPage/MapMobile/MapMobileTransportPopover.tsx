/**
 * MapMobileTransportPopover — compact transport-profile picker shown under the
 * route transport icon in the mobile map toolbar.
 *
 * Reuses the SAME source of truth as the desktop filters sheet: TRANSPORT_MODES
 * from `../transportModes`. Selecting a profile applies it immediately through
 * `setTransportMode` (route recomputes reactively) and closes the popover.
 */
import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import type { ThemedColors } from '@/hooks/useTheme'

import MapIcon from '../MapIcon'
import MapRouteCorridorControl from '../MapRouteCorridorControl'
import MapBikeProfileControl from '../MapBikeProfileControl'
import { getTransportModes, type TransportMode } from '../transportModes'
import { MapMobilePopover } from './MapMobilePopover'

interface MapMobileTransportPopoverProps {
  colors: ThemedColors
  top: number
  right?: number
  minWidth?: number
  maxWidth?: number
  currentValue: TransportMode
  onSelect: (mode: TransportMode) => void
  onRequestClose: () => void
}

const MapMobileTransportPopoverInner: React.FC<MapMobileTransportPopoverProps> = ({
  colors,
  top,
  right,
  minWidth = 176,
  maxWidth = 240,
  currentValue,
  onSelect,
  onRequestClose,
}) => {
  const { height } = useWindowDimensions()
  const maxHeight = Math.max(100, height - top - 120)
  return (
    <MapMobilePopover
      colors={colors}
      top={top}
      right={right}
      minWidth={minWidth}
      maxWidth={maxWidth}
      maxHeight={maxHeight}
      onRequestClose={onRequestClose}
      testID="map-mobile-transport-popover"
    >
      <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled">
      <View accessibilityRole="radiogroup" testID="map-mobile-transport-options">
        {getTransportModes().map((option) => {
          const selected = option.key === currentValue
          return (
            <Pressable
              key={option.key}
              testID={`map-mobile-transport-option-${option.key}`}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={() => {
                onSelect(option.key)
                // Keep the bike menu open to choose the exact profile.
                if (option.key !== 'bike') onRequestClose()
              }}
              style={({ pressed }) => [
                styles.row,
                selected && { backgroundColor: colors.primarySoft },
                pressed && !selected && { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <MapIcon
                name={option.icon}
                size={18}
                color={selected ? colors.primary : colors.text}
                style={styles.rowIcon}
              />
              <Text
                style={[
                  styles.rowText,
                  { color: selected ? colors.primaryText : colors.text },
                  selected && styles.rowTextSelected,
                ]}
                numberOfLines={1}
              >
                {option.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      {currentValue === 'bike' && <MapBikeProfileControl />}
      <MapRouteCorridorControl />
      </ScrollView>
    </MapMobilePopover>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: 44,
    minWidth: 144,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 18,
  },
  rowIcon: {
    width: 24,
    flexShrink: 0,
    textAlign: 'center',
  },
  rowTextSelected: {
    fontWeight: '700',
  },
})

export const MapMobileTransportPopover = React.memo(MapMobileTransportPopoverInner)
