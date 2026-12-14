import React from 'react'
import { Platform } from 'react-native'
import type Feather from '@expo/vector-icons/Feather'

import PlaceListCard from '@/components/places/PlaceListCard'
import { TravelCoords } from '@/types/types'
import { resolveMapPointRelatedTravelId } from '@/utils/relatedTravel'
import { resolveMapPointSourceId } from '@/api/mapPlaces'

import { PLACE_CARD_STYLE } from './constants'
import { getTransportLabel } from '../transportModes'
import { translate as i18nT } from '@/i18n'


type FeatherIcon = keyof typeof Feather.glyphMap

type WebMapAction = {
  key: string
  label: string
  icon: FeatherIcon
  onPress: () => void
  title: string
}

type ListCardAction = {
  key: string
  label: string
  icon: FeatherIcon
  onPress: () => void
  accessibilityLabel: string
  title: string
}

type DistanceInfo = {
  distanceText: string
  travelTimeText: string
} | null

type Props = {
  travel: TravelCoords
  address?: string
  title?: string
  subtitle?: string
  /** Статья, из которой точка (#2776): вторичная строка «Из статьи …». */
  sourceTitle?: string
  coord?: string
  imgUri?: string | null
  categories: string[]
  urlTravel?: string
  articleUrl?: string
  onPress?: () => void
  transportMode: 'car' | 'bike' | 'foot'
  distanceInfo: DistanceInfo
  webMapActions: WebMapAction[]
  quickActions: ListCardAction[]
  inlineActions: ListCardAction[]
  handleMainPress: () => void
  openArticle: () => void
  openTelegram: () => void
  handleAddPoint: () => void | Promise<void>
  authReady: boolean
  isAuthenticated: boolean
  isAddingPoint: boolean
  pointAdded: boolean
  isSavedPointsReady: boolean
  cardImageHeight: number
  cardWidth?: number
}

/**
 * #584 — single, photo-dominant template for the nearby-places list, identical
 * on web AND native (Android/iOS). Built on PlaceListCard → UnifiedTravelCard,
 * the same card used on the travel pages: photo is the hero (contain+blur),
 * caption/chips live BELOW the photo (not as a full-screen scrim over the
 * image), and ♥/＋ sit in the top-right corner. This replaced the old native
 * AddressListItemNative card, whose full overlay scrim + stacked text covered
 * the photo and whose no-image variant rendered a smaller "white strip" card
 * inconsistent with the photo cards (the «first card looks different» bug).
 */
const AddressListItemCard: React.FC<Props> = ({
  travel,
  address,
  title,
  subtitle,
  sourceTitle,
  coord,
  imgUri,
  categories,
  urlTravel,
  articleUrl,
  onPress,
  transportMode,
  distanceInfo,
  webMapActions,
  quickActions,
  inlineActions,
  handleMainPress,
  openArticle,
  openTelegram,
  handleAddPoint,
  authReady,
  isAuthenticated,
  isAddingPoint,
  pointAdded,
  isSavedPointsReady,
  cardImageHeight,
  cardWidth,
}) => {
  const categoryLabel = categories.join(', ')
  const placeTitle = title ?? address ?? ''
  const webActionContextName = Platform.OS === 'web' ? placeTitle.trim() || undefined : undefined
  // #2776: «12 км от вас» первым — список называется «Места рядом»; время в
  // пути есть только от пользователя (nearbyOrder.ts).
  const distanceBadges = distanceInfo
    ? [
        distanceInfo.distanceText,
        ...(distanceInfo.travelTimeText
          ? [`${getTransportLabel(transportMode)} ${distanceInfo.travelTimeText}`]
          : []),
      ]
    : []
  const sourceBadge = sourceTitle
    ? i18nT('map:components.MapPage.AddressListItem.AddressListItemCard.fromArticle', { value1: sourceTitle })
    : null
  // Secondary address line (POI titles separate the clean name from the full
  // reverse-geocoded address) follows the distance and the source article.
  const badges = [...distanceBadges, ...(sourceBadge ? [sourceBadge] : []), ...(subtitle ? [subtitle] : [])]
  const travelRecord = travel as Record<string, unknown>

  return (
    <PlaceListCard
      title={placeTitle}
      travelPointActionContextName={webActionContextName}
      imageUrl={imgUri}
      categoryLabel={categoryLabel || undefined}
      relatedTravelUrl={urlTravel}
      relatedTravelTitle={sourceTitle}
      // `urlTravel` — поле этой же записи `travel` (index.tsx:46), id из того же
      // ответа API: без него список делал бы запрос статьи на карточку (#1960).
      relatedTravelId={resolveMapPointRelatedTravelId(travel)}
      sourcePointId={resolveMapPointSourceId(travel)}
      relatedTravelCountry={typeof travelRecord.countryName === 'string' ? travelRecord.countryName : undefined}
      relatedTravelCity={typeof travelRecord.cityName === 'string' ? travelRecord.cityName : undefined}
      coord={coord}
      badges={badges}
      onCardPress={handleMainPress}
      onMediaPress={
        !onPress && (articleUrl || urlTravel) ? () => openArticle() : undefined
      }
      onCopyCoord={undefined}
      onShare={coord ? openTelegram : undefined}
      mapActions={webMapActions}
      quickActions={quickActions}
      inlineActions={webActionContextName ? inlineActions.map(action => ({
        ...action,
        accessibilityLabel: i18nT('sharedStatic:cardAction.accessibleName', {
          action: action.accessibilityLabel,
          name: webActionContextName,
        }),
      })) : inlineActions}
      // ♥ на фото = эта точка в «Мои точки» (08.11.2026); у гостя ведёт ко входу (#2778).
      onAddPoint={handleAddPoint}
      isSaved={pointAdded}
      addDisabled={!authReady || isAddingPoint || (isAuthenticated && !isSavedPointsReady)}
      isAdding={isAddingPoint || (isAuthenticated && !isSavedPointsReady)}
      imageHeight={cardImageHeight}
      width={cardWidth}
      compact
      popupAligned
      actionBudget
      titleLayout="content"
      titleNumberOfLines={2}
      style={PLACE_CARD_STYLE}
      testID="map-travel-card"
    />
  )
}

export default AddressListItemCard
