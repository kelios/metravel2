import React from 'react'
import Feather from '@expo/vector-icons/Feather'
import { Platform, View } from 'react-native'

import PlaceListCard from '@/components/places/PlaceListCard'
import type { ActionChip } from '@/components/places/PlaceListCard.types'
import { useRichMediaVisibility } from '@/components/ui/richMediaViewport'
import { translate as i18nT } from '@/i18n'
import { resolveTravelPointLabel } from '@/utils/travelDisplayLocation';


type PointLike = {
  id: string
  address: string
  coord: string
}

type ItemModel = {
  addDisabled: boolean
  categoryLabel?: string
  handleAddPointClick: (event?: { stopPropagation?: () => void }) => void
  imageUrl?: string
  inlineActions: Array<{
    icon: keyof typeof Feather.glyphMap
    key: string
    label: string
    onPress: () => void
    title?: string
  }>
  isAdding: boolean
  isSaved?: boolean
  mapActions: Array<{
    icon: keyof typeof Feather.glyphMap
    key: string
    label: string
    onPress: () => void
    title?: string
  }>
  onCardPress?: () => void
  onCopyCoord?: () => void
  onMediaPress?: () => void
  onShareCoord?: () => void
}

type PointListCardRendererProps = {
  colors: {
    textOnDark: string
    textOnPrimary: string
  }
  isMobile: boolean
  isWebGrid?: boolean
  item: PointLike
  itemModel: ItemModel
  /** Действия над точкой (сообщение о доступе, #4357) — пункты «⋯». */
  menuActions?: ActionChip[]
  numColumns: number
  onCopy: (coordStr: string) => void | Promise<void>
  onOpenMap: (coordStr: string) => void | Promise<void>
  onPointCardPress?: (point: PointLike) => void
  onShare: (coordStr: string) => void | Promise<void>
  /** dominant_color/blurhash точки из `media.address_images` (#1208). */
  placeholderBlurhash?: string | null
  placeholderColor?: string | null
  relatedTravelUrl?: string
  selected?: boolean
  responsive: {
    coordSize: number
    imageMinHeight: number
    titleSize: number
  }
  styles: Record<string, any>
}

const POINT_CARD_MARGIN_STYLE = { marginRight: 16 }
const MOBILE_WEB_PLACE_CARD_STYLE = {
  width: 'min(320px, calc(100vw - 40px))',
  maxWidth: 'min(320px, calc(100vw - 40px))',
  marginRight: 16,
} as const

const PointListCardRenderer = React.memo(function PointListCardRenderer({
  isMobile,
  isWebGrid = false,
  item,
  itemModel,
  menuActions,
  numColumns,
  onCopy,
  onShare,
  placeholderBlurhash,
  placeholderColor,
  relatedTravelUrl,
  selected,
  styles,
}: PointListCardRendererProps) {
  const isMobileWeb = Platform.OS === 'web' && isMobile

  const cardStyle = isWebGrid
    ? undefined
    : isMobileWeb
      ? MOBILE_WEB_PLACE_CARD_STYLE
      : Platform.OS === 'web'
        ? POINT_CARD_MARGIN_STYLE
        : undefined
  const cardImageHeight = isWebGrid ? 220 : isMobileWeb ? 164 : isMobile ? 320 : 180
  const mediaVisibility = useRichMediaVisibility(cardImageHeight)
  const pointName = resolveTravelPointLabel(item.address)

  return (
    <View
      testID={`travel-point-card-viewport-${item.id}`}
      aria-current={Platform.OS === 'web' && selected ? true : undefined}
      accessibilityState={selected ? { selected } : undefined}
      ref={mediaVisibility.ref}
      onLayout={mediaVisibility.onLayout}
      collapsable={false}
      style={[
        styles.col,
        Platform.OS === 'web'
          ? isWebGrid
            ? styles.colWebGrid
            : styles.colHorizontal
          : numColumns === 2
            ? styles.col2
            : styles.col1,
      ]}
    >
      <PlaceListCard
        title={pointName ?? item.address}
        travelPointActionContextName={pointName}
        primaryActionAccessibilityLabel={i18nT('travel:components.travel.PointListCardRenderer.showOnMap', {
          name: pointName ?? item.address,
        })}
        imageUrl={mediaVisibility.visible ? itemModel.imageUrl : undefined}
        placeholderColor={placeholderColor}
        placeholderBlurhash={placeholderBlurhash}
        categoryLabel={itemModel.categoryLabel}
        coord={item.coord}
        onCardPress={itemModel.onCardPress}
        onMediaPress={itemModel.onMediaPress}
        onCopyCoord={itemModel.onCopyCoord ?? (() => onCopy(item.coord))}
        onShare={itemModel.onShareCoord ?? (() => onShare(item.coord))}
        mapActions={itemModel.mapActions}
        inlineActions={itemModel.inlineActions}
        menuActions={menuActions}
        onAddPoint={itemModel.handleAddPointClick}
        addDisabled={itemModel.addDisabled}
        isAdding={itemModel.isAdding}
        isSaved={itemModel.isSaved}
        imageHeight={cardImageHeight}
        width={isWebGrid ? undefined : isMobileWeb ? undefined : Platform.OS === 'web' ? 300 : undefined}
        style={[cardStyle, selected && styles.selectedPoint]}
        webTouchAction={isMobileWeb ? 'pan-x pan-y' : undefined}
        compact
        popupAligned
        titleLayout="content"
        titleNumberOfLines={2}
        relatedTravelUrl={relatedTravelUrl}
        testID={`travel-point-card-${item.id}`}
      />
    </View>
  )
})

export default PointListCardRenderer
