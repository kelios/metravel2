import { readRetryOnce } from '@/utils/queryRetryPolicy';
import { useMemo } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useQuery } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { fetchTravelBySlug } from '@/api/travelDetailsQueries'
import FavoriteButton from '@/components/travel/FavoriteButton'
import PlaceSaveHeartButton, { type PlaceSaveHeart } from '@/components/places/PlaceSaveHeartButton'
import TravelStatusButton from '@/components/travel/TravelStatusButton'
import { normalizeRelatedTravelId, resolveRelatedTravelRef } from '@/utils/relatedTravel'
import { translate as i18nT } from '@/i18n'
import { buildTravelPath } from '@/utils/routePaths'

type Props = {
  relatedTravelUrl?: string | null
  relatedTravelId?: number | null
  fallbackTitle: string
  fallbackImageUrl?: string | null
  fallbackCountry?: string | null
  fallbackCity?: string | null
  variant?: 'overlay' | 'inline'
  style?: StyleProp<ViewStyle>
  /**
   * Карточка места умеет сохранять точку: ♥ тогда сохраняет ЭТУ точку в «Мои
   * точки», а не статью (иначе ♥ загорался на всех точках одной статьи).
   * Статус «Был / Хочу / Планирую» остаётся за статьёй.
   */
  placeSave?: PlaceSaveHeart
  /**
   * Только статус поездки, без ♥: подписанная секция «Статус поездки» карточки,
   * чей ♥ точки стоит на фото.
   */
  statusOnly?: boolean
}

const stopWebCardEvent = (event?: {
  preventDefault?: () => void
  stopPropagation?: () => void
  nativeEvent?: {
    stopPropagation?: () => void
    stopImmediatePropagation?: () => void
  }
}) => {
  if (Platform.OS !== 'web') return
  event?.preventDefault?.()
  event?.stopPropagation?.()
  event?.nativeEvent?.stopPropagation?.()
  event?.nativeEvent?.stopImmediatePropagation?.()
}

export default function RelatedTravelActionStack({
  relatedTravelUrl,
  relatedTravelId,
  fallbackTitle,
  fallbackImageUrl,
  fallbackCountry,
  fallbackCity,
  variant = 'overlay',
  style,
  placeSave,
  statusOnly = false,
}: Props) {
  const travelRef = useMemo(() => {
    const urlRef = resolveRelatedTravelRef(relatedTravelUrl)
    const explicitId = normalizeRelatedTravelId(relatedTravelId)

    if (urlRef) return explicitId != null ? { ...urlRef, id: explicitId } : urlRef
    const idRoute = buildTravelPath(explicitId)
    return explicitId != null && idRoute ? { route: idRoute, id: explicitId } : null
  }, [relatedTravelId, relatedTravelUrl])

  // For id-based URLs we already have everything the buttons need (id + fallbacks),
  // so the request is only required to resolve a slug into a numeric id. Keeping it
  // disabled for id refs avoids an N+1 of full travel-detail fetches across the list,
  // while React Query still serves cached detail data if the travel was visited.
  const needsFetch = Boolean(travelRef && !travelRef.id && travelRef.slug)

  const { data: relatedTravel } = useQuery({
    queryKey: travelRef ? queryKeys.travel(travelRef.id ?? travelRef.slug ?? 'related') : ['travel', 'related', 'missing'],
    queryFn: ({ signal }) => {
      if (!travelRef?.id && travelRef?.slug) return fetchTravelBySlug(travelRef.slug, { signal })
      return null
    },
    enabled: needsFetch,
    staleTime: 10 * 60 * 1000,
    gcTime: 20 * 60 * 1000,
    retry: readRetryOnce,
  })

  const resolvedTravelId = relatedTravel?.id ?? travelRef?.id
  const hasTravel = Boolean(travelRef && resolvedTravelId)
  if (!hasTravel && !placeSave) return null

  const travelTitle = relatedTravel?.name || fallbackTitle
  const travelUrl = relatedTravel?.url || travelRef?.route || ''
  const travelImageUrl = relatedTravel?.travel_image_thumb_url || fallbackImageUrl || undefined
  const travelCountry = relatedTravel?.countryName || fallbackCountry || undefined
  const travelCity = relatedTravel?.cityName || fallbackCity || undefined

  return (
    <View
      pointerEvents="box-none"
      style={[styles.stack, style]}
      {...(Platform.OS === 'web'
        ? ({
            dataSet: { cardAction: 'true' },
            onClick: stopWebCardEvent,
            onMouseDown: stopWebCardEvent,
          } as any)
        : null)}
    >
      {statusOnly ? null : placeSave ? (
        <PlaceSaveHeartButton {...placeSave} size={20} />
      ) : (
        <FavoriteButton
          variant="overlay"
          id={resolvedTravelId as number}
          type="travel"
          title={travelTitle}
          imageUrl={travelImageUrl}
          url={travelUrl}
          country={travelCountry}
          city={travelCity}
          size={20}
        />
      )}
      {hasTravel ? (
        <TravelStatusButton
          travelId={resolvedTravelId as number}
          travelTitle={travelTitle}
          travelUrl={travelUrl}
          travelImageUrl={travelImageUrl}
          travelCountry={travelCountry}
          travelCity={travelCity}
          travelYear={relatedTravel?.year}
          travelMonthName={relatedTravel?.monthName}
          compact={variant !== 'inline'}
          // Overlay (hero-corner) variant: no idle text — a plain icon circle like ♥
          // so it never stretches into a wide «Был / Хочу / Планирую» pill over the
          // photo. A selected status still shows its short label. The full inline
          // variant keeps the descriptive idle label.
          idleLabel={variant === 'inline' ? i18nT('travel:components.travel.RelatedTravelActionStack.byl_hochu_planiruyu_58750fb0') : undefined}
          // #3648 — this stack sits on a PLACE card, but the plan entry is the related
          // article's route: say so before the sign-in step, in the name and tooltip.
          idleAccessibilityLabel={i18nT('travel:components.travel.RelatedTravelActionStack.dobavit_marshrut_iz_stati_v_plan_33a74af3')}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: {
    flexDirection: 'column',
    // Each button sizes to its own content (compact icon circle); without this the
    // column's default `stretch` widens ♥ to match the status button, so both
    // render as wide pills over the photo instead of icons.
    alignItems: 'flex-start',
    gap: 6,
  },
})
