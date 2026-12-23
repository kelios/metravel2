import { useCallback } from 'react';
import { Pressable, View } from 'react-native'

import { Text } from '@/ui/paper'

import AddressListItem from '../AddressListItem'
import { SwipeableListItem } from '../SwipeableListItem'
import {
  getTravelItemId,
  getTravelItemSubtitle,
  getTravelItemTitle,
  IS_WEB,
} from './helpers'
import type { TravelListStyles } from './styles'
import { distanceFromOriginKm, formatDistanceFromOrigin, type ListDistanceOrigin } from './nearbyOrder'
import { formatDistance } from '@/utils/distanceCalculator'
import { globalFocusStyles } from '@/styles/globalFocus'
import { translate as i18nT } from '@/i18n'


type UseTravelItemRendererArgs = {
  categoryLabelOf?: (token: string) => string
  styles: TravelListStyles
  isMobile: boolean
  compactPreview: boolean
  compactDensity?: boolean
  buildRouteTo: (item: any) => void
  onSelectPlace?: (item: any) => void
  onHideTravel?: (id: string | number) => void
  userLocation?: { latitude: number; longitude: number } | null
  distanceOrigin?: ListDistanceOrigin | null
  transportMode: 'car' | 'bike' | 'foot'
  screenWidth: number
  onToggleFavorite?: (id: string | number) => void
  favorites: Set<string | number>
}

export function useTravelItemRenderer({
  categoryLabelOf,
  styles,
  isMobile,
  compactPreview,
  compactDensity = false,
  buildRouteTo,
  onSelectPlace,
  onHideTravel,
  userLocation,
  distanceOrigin,
  transportMode,
  screenWidth,
  onToggleFavorite,
  favorites,
}: UseTravelItemRendererArgs) {
  return useCallback(
    ({ item }: any) => {
      const itemId = getTravelItemId(item)
      const canUseItemId = itemId !== undefined && itemId !== null
      const isFavorite = canUseItemId ? favorites.has(itemId) : false

      const onHidePress =
        onHideTravel && canUseItemId ? () => onHideTravel(itemId) : undefined

      if (!IS_WEB && isMobile && compactPreview) {
        return (
          <Pressable
            onPress={() => (onSelectPlace ?? buildRouteTo)(item)}
            style={({ pressed }) => [
              styles.compactPreviewCard,
              pressed && styles.compactPreviewCardPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:components.MapPage.TravelListPanel.useTravelItemRenderer.otkryt_mesto_value1_7888779b', { value1: getTravelItemTitle(item) })}
          >
            <View style={styles.compactPreviewIcon}>
              <Text style={styles.compactPreviewIconText}>⌖</Text>
            </View>
            <View style={styles.compactPreviewText}>
              <Text style={styles.compactPreviewTitle} numberOfLines={1}>
                {getTravelItemTitle(item)}
              </Text>
              <Text style={styles.compactPreviewSubtitle} numberOfLines={1}>
                {getTravelItemSubtitle(item)}
              </Text>
            </View>
          </Pressable>
        )
      }

      if (compactDensity) {
        const title = getTravelItemTitle(item)
        const tokens = String(item?.categoryName || item?.category || item?.typeName || '').split(',').map(value => value.trim()).filter(Boolean)
        const category = tokens.map(value => categoryLabelOf ? categoryLabelOf(value) : value).join(', ')
          || i18nT('map:components.MapPage.TravelListPanel.helpers.mesto_ryadom_54760203')
        const distance = distanceFromOriginKm(item, distanceOrigin ?? null)
        const distanceLabel = distance != null && Number.isFinite(distance) && distanceOrigin
          ? formatDistanceFromOrigin(formatDistance(distance), distanceOrigin.kind) : null
        const row = (
          <Pressable testID={`nearby-compact-${String(itemId ?? '')}`}
            accessibilityRole="button"
            accessibilityLabel={[i18nT('map:components.MapPage.TravelListPanel.useTravelItemRenderer.otkryt_mesto_value1_7888779b', { value1: title }), category, distanceLabel].filter(Boolean).join(', ')}
            onPress={() => (onSelectPlace ?? buildRouteTo)(item)}
            style={({ pressed }) => [styles.nearbyCompactRow, globalFocusStyles.focusable, pressed && styles.compactPreviewCardPressed]}>
            <Text style={styles.compactPreviewTitle} numberOfLines={1}>{title}</Text>
            <Text style={styles.compactPreviewSubtitle} numberOfLines={1}>{[category, distanceLabel].filter(Boolean).join(' · ')}</Text>
          </Pressable>
        )
        // Compact rows open the same selected place/popup with full actions;
        // native retains its existing quick route/favorite swipe actions.
        if (!IS_WEB && isMobile) return <SwipeableListItem
          onFavorite={onToggleFavorite && canUseItemId ? () => onToggleFavorite(itemId) : undefined}
          onBuildRoute={() => buildRouteTo(item)} showFavorite={!!onToggleFavorite} showRoute isFavorite={isFavorite}>{row}</SwipeableListItem>
        return row
      }

      // Native mobile: favorite is handled by the swipe gesture, so the card
      // itself must NOT render a favorite button (avoids a duplicate action).
      if (!IS_WEB && isMobile) {
        return (
          <SwipeableListItem
            onFavorite={
              onToggleFavorite && canUseItemId ? () => onToggleFavorite(itemId) : undefined
            }
            onBuildRoute={() => buildRouteTo(item)}
            showFavorite={!!onToggleFavorite}
            showRoute
            isFavorite={isFavorite}
          >
            <AddressListItem
              travel={item}
              isMobile={isMobile}
              onPress={() => (onSelectPlace ?? buildRouteTo)(item)}
              onHidePress={onHidePress}
              userLocation={userLocation}
              distanceOrigin={distanceOrigin}
              transportMode={transportMode}
              onBuildRoute={() => buildRouteTo(item)}
              screenWidth={screenWidth}
            />
          </SwipeableListItem>
        )
      }

      // Web (incl. web-mobile) and native desktop: ♥ на фото карточки сохраняет
      // эту точку в «Мои точки» (PlaceListCard → onAddPoint). Раньше здесь ♥
      // слал id ТОЧКИ как id статьи в «Хочу поехать» (PATCH /travels/<point>/ → 404).
      return (
        <AddressListItem
          categoryLabelOf={categoryLabelOf}
          travel={item}
          isMobile={isMobile}
          onPress={() => (onSelectPlace ?? buildRouteTo)(item)}
          onHidePress={onHidePress}
          userLocation={userLocation}
          distanceOrigin={distanceOrigin}
          transportMode={transportMode}
          screenWidth={screenWidth}
        />
      )
    },
    [
      categoryLabelOf,
      isMobile,
      compactPreview,
      compactDensity,
      buildRouteTo,
      onSelectPlace,
      onHideTravel,
      userLocation,
      distanceOrigin,
      transportMode,
      screenWidth,
      styles,
      onToggleFavorite,
      favorites,
    ],
  )
}
