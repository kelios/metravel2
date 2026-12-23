import React, { useCallback, useMemo, useRef, useState } from 'react'
import { type ViewInstance, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import ActionListSheet, { type ActionListSheetItem } from '@/components/ui/ActionListSheet'
import MenuOverlay from '@/components/ui/MenuOverlay'
import {
  getNavigationActionVisual,
  NAVIGATION_ACTION_LABELS,
  type NavigationActionKind,
} from '@/components/navigation/navigationActionMeta'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { getNavigatorStopCoverage } from '@/utils/routeExport/navigator'
import { globalFocusStyles } from '@/styles/globalFocus'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import type { RouteWaypoint } from '@/utils/routeExport/types'
import { showToast } from '@/utils/toast'
import { webViewKeyboardProps, webViewStyle } from '@/utils/webProps'
import {
  buildTravelNavigatorUrl,
  TRAVEL_NAVIGATOR_PROVIDERS,
  type TravelNavigatorProvider,
  type GoogleTravelRouteMode,
} from '@/utils/travelNavigatorLinks'

export type TravelNavigatorMenuAnchor = { top: number; left: number }

type Props = {
  visible: boolean
  onClose: () => void
  /** `sheet` — mobile web и native (bottom sheet), `dropdown` — desktop web. */
  variant: 'sheet' | 'dropdown'
  menuId: string
  anchor?: TravelNavigatorMenuAnchor | null
  waypoints: readonly RouteWaypoint[]
  googleRouteMode?: GoogleTravelRouteMode
  /** «Маршрут по N точкам: от … до …» — куда ведёт навигатор; null — строку не показываем. */
  summary?: string | null
  /** Ширина выпадающего меню — та же, по которой TravelRouteActions считает его позицию. */
  dropdownWidth?: number
  onDownloadFullGpx?: () => void
  travelId?: number | string
  returnFocusRef: React.RefObject<ViewInstance | null>
}

// Визуальный язык навигаторов — общий с popup карты и PointNavigationMenu.
const VISUAL_KIND: Record<TravelNavigatorProvider, NavigationActionKind> = {
  google: 'google',
  yandex: 'yandex-maps',
  apple: 'apple',
  osmand: 'osm',
}

const providerLabel = (provider: TravelNavigatorProvider): string => {
  switch (provider) {
    case 'google':
      return 'Google Maps'
    case 'yandex':
      return NAVIGATION_ACTION_LABELS['yandex-maps']
    case 'apple':
      return 'Apple Maps'
    case 'osmand':
      return 'OsmAnd'
  }
}

/**
 * #2902 — меню «Открыть в навигаторе» страницы маршрута. Грузится лениво по
 * первому нажатию (React.lazy в TravelRouteActions), поэтому построители URL и
 * лист не входят в первый чанк статьи. Ссылки — только через externalLinks.
 */
function TravelNavigatorMenu({
  visible,
  onClose,
  variant,
  menuId,
  anchor,
  waypoints,
  googleRouteMode,
  summary,
  dropdownWidth,
  onDownloadFullGpx,
  travelId,
  returnFocusRef,
}: Props) {
  const { height: viewportHeight } = useWindowDimensions()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const firstItemRef = useRef<ViewInstance>(null)
  const restoreFocusRef = useRef(true)
  const [activeItem, setActiveItem] = useState(0)
  const title = i18nT('travel:components.travel.details.TravelRouteActions.openInNavigator')

  const openProvider = useCallback(
    (provider: TravelNavigatorProvider) => {
      const url = buildTravelNavigatorUrl(provider, waypoints, googleRouteMode)
      if (!url) return
      // Без await: на web новая вкладка должна открыться в том же жесте.
      void openExternalUrlInNewTab(url).then((opened) => {
        if (opened) return
        showToast({
          type: 'error',
          text1: i18nT('travel:components.travel.details.TravelRouteActions.navigatorOpenFailed'),
          visibilityTime: 3000,
        })
      })
      void sendAnalyticsEvent('travel_navigator_open', {
        provider,
        ...(travelId != null ? { travel_id: travelId } : null),
      })
    },
    [googleRouteMode, travelId, waypoints],
  )

  const items = useMemo(
    () =>
      TRAVEL_NAVIGATOR_PROVIDERS.map((provider) => {
        const visual = getNavigationActionVisual(VISUAL_KIND[provider], colors)
        const brand = providerLabel(provider)
        const { omitted } = getNavigatorStopCoverage(provider, { waypoints: [...waypoints] })
        const label = omitted ? i18nT('sharedStatic:routeNavigator.omitted', { provider: brand, value: formatInteger(omitted) }) : brand
        return {
          provider,
          label,
          visual,
          omitted,
          a11y: i18nT('travel:components.travel.details.TravelRouteActions.openInProvider', { value1: label }),
        }
      }),
    [colors, waypoints],
  )
  const providerMayLimit = items.some(item => item.omitted > 0)
  const showFullGpx = !!onDownloadFullGpx && providerMayLimit
  const fullGpxLabel = i18nT('sharedStatic:routeNavigator.fullGpx')

  const sheetActions = useMemo<ActionListSheetItem[]>(
    () =>
      [...items.map((item) => ({
        key: item.provider,
        label: item.label,
        icon: item.visual.icon,
        iconColor: item.visual.iconColor,
        iconBubbleColor: item.visual.tintBg,
        accessibilityLabel: item.a11y,
        title: item.a11y,
        testID: `travel-navigator-${item.provider}`,
        onPress: () => openProvider(item.provider),
      })), ...(showFullGpx && onDownloadFullGpx ? [{
        key: 'gpx', label: fullGpxLabel, icon: 'download' as const,
        testID: 'travel-navigator-full-gpx', onPress: onDownloadFullGpx,
      }] : [])],
    [items, openProvider, showFullGpx, onDownloadFullGpx, fullGpxLabel],
  )

  if (variant === 'sheet') {
    return (
      <ActionListSheet visible={visible} onClose={onClose} title={title} actions={sheetActions}>
        {summary ? (
          <Text style={styles.sheetSummary} testID="travel-navigator-summary">
            {summary}
          </Text>
        ) : null}
        {providerMayLimit ? <Text style={styles.sheetSummary}>{i18nT('sharedStatic:routeNavigator.providerMayLimit')}</Text> : null}
      </ActionListSheet>
    )
  }

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const { key, currentTarget, target } = event
    const arrows = key === 'ArrowDown' || key === 'ArrowUp'
    const space = key === ' ' || key === 'Spacebar'
    if (!arrows && !space && key !== 'Home' && key !== 'End') return

    const menuItems = Array.from(currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const current = menuItems.findIndex((item) => item === target)
    if (current < 0) return
    event.preventDefault()
    event.stopPropagation()
    if (space) {
      // RNW Pressable handles Enter for menuitem. Space requires activation here.
      if (!event.repeat) menuItems[current].click()
    } else if (key === 'Home') {
      menuItems[0].focus()
    } else if (key === 'End') {
      menuItems[menuItems.length - 1].focus()
    } else {
      const step = key === 'ArrowDown' ? 1 : -1
      menuItems[(current + step + menuItems.length) % menuItems.length].focus()
    }
  }

  return (
    <MenuOverlay
      visible={visible}
      onRequestClose={onClose}
      accessibilityLabel={title}
      initialFocusRef={firstItemRef}
      returnFocusRef={returnFocusRef}
      restoreFocusRef={restoreFocusRef}
      webNonModal
    >
      <View
        role="menu"
        aria-label={title}
        nativeID={menuId}
        testID="travel-navigator-dropdown"
        {...webViewKeyboardProps({ onKeyDown: onMenuKeyDown })}
        style={[
          styles.menu,
          dropdownWidth ? { width: dropdownWidth } : null,
          { top: anchor?.top ?? 120, left: anchor?.left ?? DESIGN_TOKENS.spacing.md },
          providerMayLimit ? webViewStyle({ maxHeight: Math.max(100, viewportHeight - (anchor?.top ?? 120) - DESIGN_TOKENS.spacing.md), overflowY: 'auto' }) : null,
        ]}
      >
        {summary ? (
          <Text style={styles.menuSummary} numberOfLines={4} testID="travel-navigator-summary">
            {summary}
          </Text>
        ) : null}
        {providerMayLimit ? <Text style={styles.menuSummary}>{i18nT('sharedStatic:routeNavigator.providerMayLimit')}</Text> : null}
        {items.map((item, index) => (
          <Pressable
            key={item.provider}
            ref={index === 0 ? firstItemRef : undefined}
            role="menuitem"
            tabIndex={activeItem === index ? 0 : -1}
            onFocus={() => setActiveItem(index)}
            accessibilityLabel={item.a11y}
            testID={`travel-navigator-${item.provider}`}
            onPress={() => {
              restoreFocusRef.current = false
              returnFocusRef.current?.focus()
              onClose()
              openProvider(item.provider)
            }}
            style={({ pressed }) => [
              styles.item,
              pressed && styles.itemPressed,
              globalFocusStyles.focusable,
            ]}
          >
            <View style={[styles.iconBubble, { backgroundColor: item.visual.tintBg }]}>
              <Feather name={item.visual.icon} size={16} color={item.visual.iconColor} />
            </View>
            <Text style={styles.itemText} numberOfLines={2}>
              {item.label}
            </Text>
          </Pressable>
        ))}
        {showFullGpx && onDownloadFullGpx ? <Pressable
          role="menuitem" tabIndex={activeItem === items.length ? 0 : -1}
          onFocus={() => setActiveItem(items.length)} accessibilityLabel={fullGpxLabel}
          testID="travel-navigator-full-gpx" style={[styles.item, globalFocusStyles.focusable]}
          onPress={() => { onClose(); onDownloadFullGpx(); }}>
          <View style={styles.iconBubble}><Feather name="download" size={16} color={colors.textMuted} /></View>
          <Text style={styles.itemText} numberOfLines={2}>{fullGpxLabel}</Text>
        </Pressable> : null}
      </View>
    </MenuOverlay>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    menu: {
      position: 'absolute',
      minWidth: 220,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      borderRadius: DESIGN_TOKENS.radii.lg,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      ...Platform.select({
        web: webViewStyle({ boxShadow: colors.boxShadows.modal }),
        default: { elevation: 4 },
      }),
    },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.sm,
      marginHorizontal: DESIGN_TOKENS.spacing.xs,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      borderRadius: DESIGN_TOKENS.radii.sm,
    },
    // Строка цели маршрута: вторичный текст над списком провайдеров.
    menuSummary: {
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      paddingTop: DESIGN_TOKENS.spacing.xs,
      paddingBottom: DESIGN_TOKENS.spacing.sm,
      fontSize: DESIGN_TOKENS.typography.sizes.xs,
      lineHeight: 18,
      color: colors.textMuted,
    },
    sheetSummary: {
      paddingBottom: DESIGN_TOKENS.spacing.sm,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      lineHeight: 20,
      color: colors.textMuted,
    },
    itemPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    iconBubble: {
      width: 28,
      height: 28,
      borderRadius: DESIGN_TOKENS.radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemText: {
      flex: 1,
      fontSize: DESIGN_TOKENS.typography.sizes.sm,
      fontWeight: DESIGN_TOKENS.typography.weights.medium,
      color: colors.text,
    },
  })

export default React.memo(TravelNavigatorMenu)
