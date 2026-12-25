import { useQuery } from '@tanstack/react-query'

import { fetchYearInReview, type YearInReview } from '@/api/advent'
import { queryKeys } from '@/api/queryKeys'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { readRetryOnce } from '@/utils/queryRetryPolicy'
import { useAdventSessionKey, useAdventClock } from '@/hooks/useAdventTimeZone'
import { isCurrentAdventClock } from '@/utils/advent/adventTimezone'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'

/** Личные «Итоги года» для финальной дверцы адвента (#2868, бэкенд — #2865). */
export function useYearInReviewQuery(year: number, enabled = true) {
  const owner = useQueryOwner()
  const sessionKey = useAdventSessionKey()
  const active = enabled && owner !== null && sessionKey !== null
  const { timeZone, localDay } = useAdventClock(active)
  const query = useQuery<YearInReview>({
    queryKey: queryKeys.adventYearInReview(owner, year, timeZone, sessionKey, localDay),
    queryFn: ({ signal }) => fetchYearInReview(year, signal, timeZone, sessionKey, localDay),
    enabled: active,
    // Агрегат кэшируется на сервере на час — чаще перезапрашивать незачем.
    staleTime: 10 * 60 * 1000,
    retry: readRetryOnce,
  })
  const fresh = active && sessionKey === getCatalogMatchScopeKey() && isCurrentAdventClock(timeZone, localDay)
  // Treat a stale clock as waiting for the new key, never as an empty year.
  return fresh ? query : { ...query, data: undefined, error: null, isLoading: active, isPending: true, isSuccess: false, isError: false, status: 'pending' as const }
}
