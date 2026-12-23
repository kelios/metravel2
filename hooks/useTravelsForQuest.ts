import { hasNearLocation, nearLocationKey, toNearLocationParams } from '@/api/nearLocationQuery'
import { readRetryTwice } from '@/utils/queryRetryPolicy';
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { ApiError } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import { fetchTravels } from '@/api/travelsQueries'
import { fetchTravelsNearLocation } from '@/api/travelListQueries'
import { queryConfigs } from '@/utils/reactQueryConfig'
import {
  findTravelsNearLocation,
  type TravelForLocationMatch,
  type TravelLocationQuery,
} from '@/utils/travelForLocation'
import type { Travel } from '@/types/types'

const FETCH_PAGE_SIZE = 30

/**
 * Возвращает travel-статьи, подходящие под локацию квеста, для блока
 * «Путешествия по этому городу» на странице квеста.
 *
 * Первично читает серверный /travels/near-location/ (score/distance с бэка);
 * на старом деплое без эндпоинта (404) — graceful fallback на клиентский расчёт
 * (поиск по названию города + фильтрация по близости к точкам квеста).
 */
export function useTravelsForQuest(
  query: TravelLocationQuery,
  opts?: { limit?: number; enabled?: boolean; authoritativeOnly?: boolean },
): { matches: TravelForLocationMatch[]; loading: boolean } {
  const { cityName, countryName, countryCode, coords } = query
  const limit = opts?.limit
  const authoritativeOnly = opts?.authoritativeOnly ?? false
  const enabledOpt = opts?.enabled ?? true
  const enabled = enabledOpt && hasNearLocation(query)

  const {
    data: serverData,
    isLoading: serverLoading,
    error: serverError,
  } = useQuery({
    queryKey: queryKeys.travelsNearLocation(nearLocationKey(query, limit, authoritativeOnly)),
    enabled,
    queryFn: async ({ signal }) => fetchTravelsNearLocation(toNearLocationParams(query, 'travel', limit), { signal }),
    retry: readRetryTwice,
    ...queryConfigs.paginated,
  })

  const serverUnavailable = serverError instanceof ApiError && serverError.status === 404

  const serverMatches = useMemo<TravelForLocationMatch[]>(() => {
    if (!serverData) return []
    return serverData.map((item) => ({
      travel: item.travel,
      score: item.score,
      distanceKm: item.distanceKm ?? Infinity,
    }))
  }, [serverData])

  // Клиентский fallback: подгружаем список только если серверный эндпоинт 404.
  const searchTerm = (cityName || countryName || '').trim()
  const fallbackEnabled = !authoritativeOnly && enabledOpt && serverUnavailable && searchTerm.length > 0

  const { data: fallbackData, isLoading: fallbackLoading } = useQuery<Travel[]>({
    queryKey: queryKeys.travelsForQuest(searchTerm),
    enabled: fallbackEnabled,
    queryFn: async ({ signal }) => {
      const result = await fetchTravels(0, FETCH_PAGE_SIZE, searchTerm, {}, { signal })
      return Array.isArray(result.data) ? result.data : []
    },
    ...queryConfigs.paginated,
  })

  const fallbackMatches = useMemo<TravelForLocationMatch[]>(() => {
    if (!fallbackEnabled) return []
    const travels = fallbackData ?? []
    if (!travels.length) return []
    return findTravelsNearLocation(
      travels,
      { cityName, countryName, countryCode, coords },
      typeof limit === 'number' ? { limit } : undefined,
    )
  }, [fallbackEnabled, fallbackData, cityName, countryName, countryCode, coords, limit])

  if (serverUnavailable) {
    return { matches: fallbackMatches, loading: fallbackEnabled && fallbackLoading }
  }
  return { matches: serverMatches, loading: enabled && serverLoading }
}
