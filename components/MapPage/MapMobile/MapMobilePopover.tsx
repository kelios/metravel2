/**
 * MapMobilePopover — compact dropdown anchored under a top-overlay icon button.
 *
 * Used by the mobile map icon-toolbar for the Радиус and Слои entry points, so a
 * lightweight inline action does not need to open the 70% filters sheet.
 *
 * Cross-platform: pure RN primitives only (View / Pressable / absolute
 * positioning). No DOM-only API — works on RN Web and native alike.
 *
 * Behaviour:
 *  - Renders a full-screen transparent backdrop (Pressable) that closes the
 *    popover on a tap outside the card.
 *  - The card itself is absolutely positioned just below the toolbar icons
 *    (caller passes the resolved `top`) and aligned by a caller-provided right
 *    edge offset so compact cards can sit under their own toolbar icon.
 *  - Web keyboard (#3651): Escape — while focus is in the card or still on the
 *    button that opened it — closes the popover and returns focus to that button.
 */
import React, { useEffect, useRef } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import type { ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'


interface MapMobilePopoverProps {
  colors: ThemedColors
  /** Absolute top offset (safe-area + toolbar height + small gap). */
  top: number
  /**
   * Right edge offset of the card. Defaults to the mobile FAB-rail value (12).
   * The desktop floating «Слои» icon passes its own offset so the popover anchors
   * to that icon instead of the mobile toolbar.
   */
  right?: number
  /** Card max width. Defaults to 280 (mobile). Desktop uses a slightly wider card. */
  maxWidth?: number
  /** Card min width. Defaults to 200. Compact popovers (radius) pass a smaller value. */
  minWidth?: number
  /**
   * Card height cap (#2243-III): the desktop branch passes the room down to the
   * floating dock (`useDockReservePx`), so the card never runs under it — the
   * body scrolls instead (Android landscape: «Слои» ran over the dock).
   */
  maxHeight?: number
  onRequestClose: () => void
  children: React.ReactNode
  testID?: string
  accessibleRegionName?: string
}

const shadowWeb = {
  boxShadow: '0 8px 24px rgba(15,23,42,0.18)',
} as const

const shadowNative = {
  shadowColor: DESIGN_TOKENS.colors.text,
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.18,
  shadowRadius: 14,
  elevation: 8,
} as const

const MapMobilePopoverInner: React.FC<MapMobilePopoverProps> = ({
  colors,
  top,
  right = 12,
  maxWidth = 280,
  minWidth = 200,
  maxHeight,
  onRequestClose,
  children,
  testID,
  accessibleRegionName,
}) => {
  const cardRef = useRef<React.ElementRef<typeof View>>(null)
  const onRequestCloseRef = useRef(onRequestClose)
  onRequestCloseRef.current = onRequestClose

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    const card = cardRef.current as unknown as HTMLElement | null
    if (!card || typeof card.contains !== 'function') return
    // Popover opens from its toolbar button and focus stays there; remember it so
    // Escape can hand focus back instead of dropping it on <body>.
    const active = document.activeElement
    const opener = active instanceof HTMLElement && active !== document.body && !card.contains(active)
      ? active
      : null

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const fromCard = target instanceof Node && card.contains(target)
      if (!fromCard && (!opener || target !== opener)) return
      event.preventDefault()
      event.stopPropagation()
      onRequestCloseRef.current()
      if (opener?.isConnected) opener.focus()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      testID={testID}
    >
      {/* Tap-outside catcher: closes the popover when tapping anywhere off-card. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onRequestClose}
        {...(accessibleRegionName
          ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const, 'aria-hidden': true, tabIndex: -1 as const }
          : { accessibilityRole: 'button' as const, accessibilityLabel: i18nT('common:action.close') })}
        testID={testID ? `${testID}-backdrop` : undefined}
      />

      <View
        ref={cardRef}
        {...(accessibleRegionName && Platform.OS === 'web'
          ? { role: 'region' as const, accessibilityLabel: accessibleRegionName }
          : {})}
        testID={testID ? `${testID}-card` : undefined}
        style={[
          styles.card,
          {
            top,
            right,
            maxWidth,
            minWidth,
            width: minWidth,
            ...(maxHeight != null ? { maxHeight } : null),
            backgroundColor: colors.surface,
            borderColor: colors.borderLight,
          },
          Platform.OS === 'web' ? shadowWeb : shadowNative,
        ]}
        pointerEvents="auto"
      >
        {children}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
})

export const MapMobilePopover = React.memo(MapMobilePopoverInner)
