import { useQuery } from '@tanstack/react-query'

import { fetchYearInReview, type YearInReview } from '@/api/advent'
import { queryKeys } from '@/api/queryKeys'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { readRetryOnce } from '@/utils/queryRetryPolicy'
import { assertCurrentAdventTimeZone } from '@/utils/advent/adventTimezone'
import { useAdventTimeZone } from '@/hooks/useAdventTimeZone'

/** Личные «Итоги года» для финальной дверцы адвента (#2868, бэкенд — #2865). */
export function useYearInReviewQuery(year: number, enabled = true) {
  const owner = useQueryOwner()
  const timeZone = useAdventTimeZone(enabled && owner !== null)
  return useQuery<YearInReview>({
    queryKey: queryKeys.adventYearInReview(owner, year, timeZone),
    queryFn: ({ signal }) => {
      assertCurrentAdventTimeZone(timeZone)
      return fetchYearInReview(year, signal, timeZone)
    },
    enabled: enabled && owner !== null,
    // Агрегат кэшируется на сервере на час — чаще перезапрашивать незачем.
    staleTime: 10 * 60 * 1000,
    retry: readRetryOnce,
  })
}
