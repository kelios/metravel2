import React from 'react'
import {
  Platform,
  type StyleProp,
  View,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useRouter, type Href } from 'expo-router'

import {
  buildAppleMapsUrl,
  buildGoogleMapsUrl,
  buildOpenStreetMapUrl,
  buildOrganicMapsUrl,
  buildTelegramShareUrl,
  buildWazeUrl,
  buildYandexMapsUrl,
  buildYandexNaviUrl,
} from '@/components/MapPage/Map/mapLinks'
import {
  resolvePlaceSourceCardFields,
  usePlaceSourcePagerState,
} from '@/components/MapPage/Map/PlacePopupCard/usePlaceSourcePagerState'
import PlaceGamesBadge from '@/components/places/PlaceGamesBadge'
import PlaceListCard from '@/components/places/PlaceListCard'
import PlaceRatingSection from '@/components/places/PlaceRatingSection'
import PlaceDiscussionButton from '@/components/places/PlaceDiscussionButton'
import EmptyState, { type EmptyStateProps } from '@/components/ui/EmptyState'
import { DESIGN_COLORS, DESIGN_TOKENS } from '@/constants/designSystem'
import { useSavedPointToggle } from '@/hooks/map/useSavedPointToggle'
import { readPlaceDiscussionParam } from '@/components/places/placeDiscussionUrl'
import { useAuthStore } from '@/stores/authStore'
import { PointStatus } from '@/types/userPoints'
import { buildLoginHref } from '@/utils/authNavigation'
import { getCatalogPlaceTitleParts, type CatalogPlaceMapSource } from '@/utils/catalogPlaceNavigation'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import { catalogLocalityLabel, type CatalogPlace } from '@/utils/placesCatalog'
import { normalizeRelatedTravelRoute } from '@/utils/relatedTravel'
import { showToast } from '@/utils/toast'

import { type PlacesStyles } from './PlacesScreen.styles'
import { translate as i18nT } from '@/i18n'
import { useTranslation } from '@/i18n/LocaleProvider'
import { buildTravelPath } from '@/utils/routePaths'


export const PlaceCard = React.memo(function PlaceCard({
  place,
  styles,
  onOpenMap,
  onOpenTravel,
  containerStyle,
  priority = false,
  requestedDiscussionId = null,
}: {
  place: CatalogPlace
  styles: PlacesStyles
  onOpenMap: (place: CatalogPlace, source?: CatalogPlaceMapSource) => void
  onOpenTravel: (url: string) => void
  containerStyle?: StyleProp<ViewStyle>
  // Above-the-fold cards (first viewport row(s)) decode eagerly with high
  // priority so the first screen shows sharp photos instead of blur on load.
  priority?: boolean
  /** Точка, чьё обсуждение открыто в адресе (`?discussion=`, #3706). */
  requestedDiscussionId?: number | null
}) {
  const { width: viewportWidth } = useWindowDimensions()
  const isMobileCard = viewportWidth < 760
  const compactCardWidth =
    isMobileCard
      ? Math.max(0, viewportWidth - DESIGN_TOKENS.spacing.lg * 2)
      : undefined
  const canPageSources = place.placeId != null && !!place.primarySource && (place.sourceCount ?? 1) > 1
  const pager = usePlaceSourcePagerState(canPageSources ? place : null, canPageSources, { loadOnInteraction: true })
  const hasPager = canPageSources && pager.sourceCount > 1
  const sourceFields = resolvePlaceSourceCardFields(place, pager, hasPager)
  const primaryImageUrl = place.travelImageLandscapeUrl || place.imageUrl || place.travelImageThumbUrl || null
  const imageUrl = (pager.isPrimarySourceActive && primaryImageUrl) || sourceFields.imageUrl || null
  const rawSourceTravelId = pager.activeSource?.travelId
  const sourceTravelId = rawSourceTravelId != null && Number.isSafeInteger(rawSourceTravelId) && rawSourceTravelId > 0
    ? rawSourceTravelId
    : null
  const articleUrl = sourceFields.articleUrl || (sourceTravelId != null ? buildTravelPath(sourceTravelId) ?? '' : '')
  // #3705: «На карте» ведёт к материалу, который человек выбрал стрелками, —
  // те же статья и фото, что у «Прочитать». Под основным материалом карта
  // берёт поля записи каталога, как раньше.
  const mapSource: CatalogPlaceMapSource | undefined = hasPager && !pager.isPrimarySourceActive
    ? {
        travelUrl: articleUrl,
        travelId: sourceTravelId,
        pointId: pager.activeSource?.pointId,
        imageUrl: sourceFields.imageUrl,
      }
    : undefined
  const relatedTravelUrl = normalizeRelatedTravelRoute(place.urlTravel)
  const placeName = React.useMemo(
    () => getCatalogPlaceTitleParts(place),
    [place],
  )
  const cardTitle = placeName.title
  const { t } = useTranslation()
  const nameAction = React.useCallback((action: string) => Platform.OS === 'web'
    ? t('sharedStatic:cardAction.accessibleName', { action, name: cardTitle })
    : action, [t, cardTitle])
  const addressBadge =
    placeName.subtitle && placeName.subtitle !== place.country ? placeName.subtitle : null
  const mapActions = React.useMemo(() => {
    const coord = String(place.coord ?? '').trim()
    if (!coord) return []
    const openUrl = (url: string) => {
      if (!url) return
      void openExternalUrlInNewTab(url)
    }
    return [
      {
        key: 'google',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.google_1ed2bb53'),
        icon: 'map-pin' as const,
        onPress: () => openUrl(buildGoogleMapsUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_google_maps_e92ad312')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.google_maps_21ccdb93'),
      },
      {
        key: 'apple',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.apple_11b09cc1'),
        icon: 'map' as const,
        onPress: () => openUrl(buildAppleMapsUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_apple_maps_4f8a4d4c')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.apple_maps_f07affbe'),
      },
      {
        key: 'organic',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.organic_17020c34'),
        icon: 'compass' as const,
        onPress: () => openUrl(buildOrganicMapsUrl(coord, place.title)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_organic_maps_58bf3ebf')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.organic_maps_e6811b80'),
      },
      {
        key: 'waze',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.waze_70400860'),
        icon: 'navigation' as const,
        onPress: () => openUrl(buildWazeUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_waze_f566b9af')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.waze_70400860'),
      },
      {
        key: 'yandex-maps',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.yandeks_karty_7cc978d3'),
        icon: 'map' as const,
        onPress: () => openUrl(buildYandexMapsUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_yandeks_kartah_dc0d96b1')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.yandeks_karty_7cc978d3'),
      },
      {
        key: 'yandex',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.yandeks_navi_3ac1bd0a'),
        icon: 'navigation-2' as const,
        onPress: () => openUrl(buildYandexNaviUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_yandeks_navigatore_43357804')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.yandeks_navigator_8d74e5ee'),
      },
      {
        key: 'osm',
        label: i18nT('map:screens.tabs.PlacesScreen_parts.osm_ed588289'),
        icon: 'map' as const,
        onPress: () => openUrl(buildOpenStreetMapUrl(coord)),
        accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_tochku_v_openstreetmap_2749d390')),
        title: i18nT('map:screens.tabs.PlacesScreen_parts.openstreetmap_b86b5aff'),
      },
    ]
  }, [nameAction, place.coord, place.title])

  // ─── Popup-parity actions (mirror the map PlacePopupCard) ───
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const authReady = useAuthStore((s) => s.authReady)
  // #2778: гость жмёт «Сохранить» → вход с возвратом в каталог, а не тост.
  // Экран читает авторизацию из authStore, поэтому вход строится тут, без
  // useRequireAuth (тому нужен AuthProvider).
  const router = useRouter()
  const requireAuth = React.useCallback(() => {
    // web возвращает на текущий адрес с фильтрами, native — на `/places`.
    router.push(buildLoginHref({ intent: 'save-point', fallbackRedirect: '/places', subject: cardTitle }) as Href)
  }, [cardTitle, router])

  // Оценка места — авторизованное действие. Гостю показываем строку рейтинга
  // только когда у места уже есть оценки (иначе на каждой карточке висели бы
  // пустые звёзды, которые всё равно нельзя нажать).
  const showRating = isAuthenticated || (place.rating?.value ?? 0) > 0
  const pointId = readPlaceDiscussionParam(place.id)
  const hasDiscussion = pointId !== null

  const normalizedCoord = React.useMemo(() => {
    const parts = String(place.coord ?? '')
      .replace(/;/g, ',')
      .split(',')
      .map((v) => v.trim())
    if (parts.length < 2) return null
    const lat = Number(parts[0])
    const lng = Number(parts[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    return { lat, lng }
  }, [place.coord])

  const { isSaved, isReady: isSavedPointsReady, removeSaved, createPoint } = useSavedPointToggle({
    coord: normalizedCoord,
    enabled: isAuthenticated,
  })
  const [isAdding, setIsAdding] = React.useState(false)

  const handleCopyCoord = React.useCallback(async () => {
    const coord = String(place.coord ?? '').trim()
    if (!coord) return
    try {
      await Clipboard.setStringAsync(coord)
      void showToast({ type: 'success', text1: i18nT('map:screens.tabs.PlacesScreen_parts.koordinaty_skopirovany_c418ae29'), position: 'bottom' })
    } catch {
      void showToast({ type: 'error', text1: i18nT('map:screens.tabs.PlacesScreen_parts.ne_udalos_skopirovat_koordinaty_3d38f60d'), position: 'bottom' })
    }
  }, [place.coord])

  const handleShare = React.useCallback(() => {
    const coord = String(place.coord ?? '').trim()
    if (!coord) return
    const url = buildTelegramShareUrl(coord)
    if (!url) return
    void openExternalUrlInNewTab(url)
  }, [place.coord])

  const handleAddPoint = React.useCallback(async () => {
    if (!authReady) return
    if (!isAuthenticated) {
      requireAuth()
      return
    }
    if (!isSavedPointsReady) return
    if (isAdding || !normalizedCoord) return

    // #334 toggle parity: a second tap on an already-saved point removes it.
    if (isSaved) {
      setIsAdding(true)
      try {
        await removeSaved()
        void showToast({ type: 'success', text1: i18nT('map:screens.tabs.PlacesScreen_parts.tochka_ubrana_iz_moih_tochek_87df65a9'), position: 'bottom' })
      } catch {
        void showToast({ type: 'error', text1: i18nT('map:screens.tabs.PlacesScreen_parts.ne_udalos_ubrat_tochku_542a3a58'), position: 'bottom' })
      } finally {
        setIsAdding(false)
      }
      return
    }

    const categoryName = place.category || undefined
    const payload: Record<string, unknown> = {
      name: place.address || place.title || i18nT('map:screens.tabs.PlacesScreen_parts.tochka_a9619593'),
      address: place.address,
      latitude: normalizedCoord.lat,
      longitude: normalizedCoord.lng,
      color: DESIGN_COLORS.travelPoint,
      status: PointStatus.PLANNING,
      category: categoryName,
      categoryName,
    }
    const photo = place.travelImageThumbUrl || primaryImageUrl
    if (photo) payload.photo = photo

    setIsAdding(true)
    try {
      await createPoint(payload)
      void showToast({ type: 'success', text1: i18nT('map:screens.tabs.PlacesScreen_parts.tochka_dobavlena_v_moi_tochki_c854cbfa'), position: 'bottom' })
    } catch {
      void showToast({ type: 'error', text1: i18nT('map:screens.tabs.PlacesScreen_parts.ne_udalos_sohranit_tochku_be4fcb92'), position: 'bottom' })
    } finally {
      setIsAdding(false)
    }
  }, [
    authReady,
    isAuthenticated,
    requireAuth,
    isSavedPointsReady,
    isAdding,
    isSaved,
    normalizedCoord,
    removeSaved,
    createPoint,
    place.address,
    place.title,
    place.category,
    place.travelImageThumbUrl,
    primaryImageUrl,
  ])

  // The grid sizing (flexBasis/min/maxWidth) MUST live on this outer wrapper —
  // it is the direct flex child of `cardsGrid`. UnifiedTravelCard always renders
  // its own `CardWrapper` View around the styled container, so passing the grid
  // style down to the card would land it one level too deep and collapse every
  // card to a full-width single column. The card fills this wrapper instead.
  return (
    <View style={[styles.card, containerStyle]} testID={`places-card-slot-${place.id}`}>
      <PlaceListCard
        title={cardTitle}
        gamesSlot={place.placeId && place.activitiesCount ? (
          <PlaceGamesBadge key={place.placeId} id={String(place.placeId)} count={place.activitiesCount} />
        ) : null}
        imageUrl={imageUrl}
        placeholderColor={pager.isPrimarySourceActive ? place.placeholderColor : undefined}
        placeholderBlurhash={pager.isPrimarySourceActive ? place.placeholderBlurhash : undefined}
        categoryLabel={place.category}
        coord={place.coord}
        rating={place.rating}
        announceRatingVotes
        actionContextName={cardTitle}
        badges={[
          catalogLocalityLabel(place),
          ...(place.country ? [place.country] : []),
          ...(addressBadge ? [addressBadge] : []),
        ]}
        ratingSlot={
          showRating || hasDiscussion ? (
            <>
              {showRating && (
                <PlaceRatingSection
                  placeId={place.id}
                  initialRating={place.rating?.value ?? null}
                  initialCount={place.rating?.count ?? 0}
                  compact
                  hideDuplicateWebSummary={(place.rating?.value ?? 0) > 0}
                  // Агрегат уже в ответе каталога — не дёргаем GET на каждую карточку.
                  autoFetch={false}
                  testID={`places-rating-${place.id}`}
                />
              )}
              {hasDiscussion && <PlaceDiscussionButton key={pointId} pointId={pointId} placeTitle={cardTitle} requestedFromUrl={requestedDiscussionId === pointId} />}
            </>
          ) : null
        }
        relatedTravelUrl={relatedTravelUrl}
        relatedTravelImageUrl={primaryImageUrl}
        relatedTravelId={place.relatedTravelId}
        sourcePointId={place.sourcePointId}
        relatedTravelCountry={place.country}
        sourcePager={hasPager ? {
          total: pager.sourceCount,
          currentIndex: pager.activeSourceIndex,
          articleTitle: sourceFields.articleTitle || (pager.isPrimarySourceActive ? place.primarySource?.articleTitle : ''),
          onPrev: pager.goPrev,
          onNext: pager.goNext,
          loadStatus: pager.sourceLoadStatus,
        } : undefined}
        onCardPress={() => onOpenMap(place, mapSource)}
        primaryActionAccessibilityLabel={i18nT('map:screens.tabs.PlacesScreen_parts.openPlaceOnMap', { name: cardTitle })}
        mapActions={mapActions}
        preferNavigator={!!normalizedCoord && Math.abs(normalizedCoord.lat) <= 90 && Math.abs(normalizedCoord.lng) <= 180 && /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*[,;]\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*$/.test(String(place.coord ?? ''))}
        // #2778: в ряду ≤3 плиток — одна основная, «Сохранить», «Навигация». Тап по
        // карточке и фото уже открывает карту, поэтому видимой остаётся
        // «Прочитать» (единственный путь к статье), а «На карте» — пункт листа.
        inlineActions={
          [
            ...(articleUrl
              ? [
                  {
                    key: 'article',
                    label: i18nT('map:screens.tabs.PlacesScreen_parts.statya_28264f10'),
                    icon: 'file-text' as const,
                    onPress: () => onOpenTravel(articleUrl),
                    webHref: normalizeRelatedTravelRoute(articleUrl) ?? undefined,
                    title: i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_statyu_6f4d1411'),
                    accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_statyu_6f4d1411')),
                  },
                ]
              : []),
            ...(normalizedCoord
              ? [
                  {
                    key: 'open-map',
                    label: i18nT('map:screens.tabs.PlacesScreen_parts.na_karte_d98b1d80'),
                    icon: 'map-pin' as const,
                    onPress: () => onOpenMap(place, mapSource),
                    accessibilityLabel: nameAction(i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_mesto_na_karte_abcb0a9d')),
                    title: i18nT('map:screens.tabs.PlacesScreen_parts.otkryt_na_karte_6b6df4a9'),
                  },
                ]
              : []),
          ]
        }
        onCopyCoord={normalizedCoord ? handleCopyCoord : undefined}
        onShare={normalizedCoord ? handleShare : undefined}
        onAddPoint={normalizedCoord ? handleAddPoint : undefined}
        // ♥ на фото = эта точка в «Мои точки» (08.11.2026); у гостя ведёт ко входу (#2778).
        isSaved={isSaved}
        addDisabled={!authReady || !normalizedCoord || isAdding || (isAuthenticated && !isSavedPointsReady)}
        isAdding={isAdding || (isAuthenticated && !isSavedPointsReady)}
        imageHeight={isMobileCard ? 240 : 280}
        eagerImage={priority}
        width={compactCardWidth}
        compact
        popupAligned
        actionBudget
        titleLayout="content"
        titleNumberOfLines={2}
        style={styles.cardFill}
        // Desktop: ряд сетки растянут по самой высокой карточке — каждая карточка
        // заполняет ячейку, ряд действий прижат к низу. Mobile — по контенту.
        fillHeight={!isMobileCard}
        testID={`places-card-${place.id}`}
      />
    </View>
  )
})

export function SkeletonGrid({
  styles,
  isCompact,
  isWide,
  count = isCompact ? 4 : isWide ? 6 : 4,
  testID = 'places-cards-grid',
}: {
  styles: PlacesStyles
  isCompact: boolean
  isWide: boolean
  count?: number
  testID?: string
}) {
  return (
    <View style={styles.cardsGrid} testID={testID}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[styles.card, styles.cardInner, styles.skeletonCard]}
          testID={`places-skeleton-card-${i}`}
        >
          <View style={styles.skeletonImage} />
          <View style={styles.skeletonBody}>
            <View style={[styles.skeletonLine, { width: '45%', height: 20 }]} />
            <View style={[styles.skeletonLine, { width: '70%', height: 14 }]} />
            <View style={[styles.skeletonLine, { width: '55%', height: 14 }]} />
            <View style={[styles.skeletonLine, { width: '100%', height: 1 }]} />
            <View style={styles.skeletonActions}>
              <View style={[styles.skeletonLine, { flex: 1, height: 36, borderRadius: DESIGN_TOKENS.radii.sm }]} />
              <View style={[styles.skeletonLine, { flex: 1, height: 36, borderRadius: DESIGN_TOKENS.radii.sm }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  )
}

// Тонкая обёртка над единым EmptyState (#2104): пустота/ошибка внутри списка мест,
// основное действие с pending-подписью на время рефетча.
export function StateBlock({
  icon,
  variant,
  title,
  description,
  actionLabel,
  onAction,
  secondaryAction,
  moreActions,
  pending = false,
  pendingLabel,
}: {
  icon: string
  variant: NonNullable<EmptyStateProps['variant']>
  title: string
  description: string
  actionLabel: string
  onAction: () => void
  secondaryAction?: EmptyStateProps['secondaryAction']
  moreActions?: EmptyStateProps['moreActions']
  pending?: boolean
  pendingLabel?: string
}) {
  return (
    <EmptyState
      density="compact"
      variant={variant}
      icon={icon}
      title={title}
      description={description}
      secondaryAction={secondaryAction}
      moreActions={moreActions}
      action={{
        label: pending ? (pendingLabel ?? actionLabel) : actionLabel,
        accessibilityLabel: actionLabel,
        onPress: onAction,
        loading: pending,
      }}
    />
  )
}
