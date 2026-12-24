import { useCallback, useMemo, useState } from 'react'
import { useIsFetching } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { useProgressiveLoad } from '@/hooks/useProgressiveLoading'
import type { Travel } from '@/types/types'

import {
  areSameTravelLists,
  getTravelDetailsSidebarSectionFlags,
  TRAVEL_DETAILS_SIDEBAR_PROGRESSIVE_LOAD_CONFIG,
} from './travelDetailsSidebarSectionModel'

const EMPTY_RELATED_TRAVELS: Travel[] = []

type UseTravelDetailsSidebarSectionModelArgs = {
  canRenderHeavy: boolean
  travel: Travel
}

export function useTravelDetailsSidebarSectionModel({
  canRenderHeavy,
  travel,
}: UseTravelDetailsSidebarSectionModelArgs) {
  const travelId = Number(travel.id)
  // The Near query is keyed by ID (including same-ID slug aliases). Derive
  // stale rows away synchronously without clearing a mounted child's cached reply.
  const [near, setNear] = useState<{ travelId: number; rows: Travel[] } | null>(null)
  const relatedTravels = near?.travelId === travelId ? near.rows : EMPTY_RELATED_TRAVELS
  const [emptyNavigationId, setEmptyNavigationId] = useState<number | null>(null)
  const handleNavigationEmptySettled = useCallback((settled: boolean) => {
    setEmptyNavigationId(previous => settled ? travelId : previous === travelId ? null : previous)
    if (settled) setNear(previous => previous?.travelId === travelId ? null : previous)
  }, [travelId])
  const { hasValidTravelId, progressiveEnabled, shouldShowNavigationArrows } = useMemo(
    () =>
      getTravelDetailsSidebarSectionFlags({
        canRenderHeavy,
        relatedTravels,
        travelId: travel.id,
      }),
    [canRenderHeavy, relatedTravels, travel.id]
  )

  const handleTravelsLoaded = useCallback((travels: Travel[]) => {
    setNear(previous => previous?.travelId === travelId && areSameTravelLists(previous.rows, travels)
      ? previous : { travelId, rows: travels })
  }, [travelId])

  const { setElementRef: setNearRef, shouldLoad: nearInViewport } = useProgressiveLoad({
    ...TRAVEL_DETAILS_SIDEBAR_PROGRESSIVE_LOAD_CONFIG,
    enabled: progressiveEnabled,
  })

  // The deferred wrapper releases its height reserve when the sidebar frame
  // stops resizing, and both lists go quiet on their own skeletons long before
  // the payloads land. Reporting is therefore suppressed while either list is
  // in flight; an empty or failed response still ends the fetch, so this can
  // never strand the section behind its placeholder. #4304: requests that are not
  // sent yet count too. A reader who jumps past the section leaves it above the
  // inner scroller, where the observer stays silent until its 1000 ms timer; the
  // reserve was released meanwhile and «Похожие» pushed the comments by 1387 px.
  const awaitingRequests = hasValidTravelId && !nearInViewport
  const nearFetching = useIsFetching({
    queryKey: queryKeys.travelsNear(Number(travel.id)),
  })
  const popularFetching = useIsFetching({ queryKey: queryKeys.travelsPopular() })
  // #2459: «Похожие статьи» грузятся в тот же кадр сайдбара (до 4 с); пока запрос
  // в полёте, резерв не отпускается, иначе каркас блока потом вырос бы в карточки
  // или схлопнулся уже под освобождённой высотой.
  const aiSimilarFetching = useIsFetching({
    queryKey: queryKeys.aiSimilarSource('travel', Number(travel.id)),
  })

  return {
    handleTravelsLoaded,
    handleNavigationEmptySettled,
    navigationEmptySettled: emptyNavigationId === travelId,
    hasValidTravelId,
    listsFetching: awaitingRequests || nearFetching + popularFetching + aiSimilarFetching > 0,
    nearInViewport,
    relatedTravels,
    setNearRef,
    shouldShowNavigationArrows,
  }
}
