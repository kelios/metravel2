import { useQuery } from '@tanstack/react-query'
import { fetchFiltersCountryOptimized } from '@/api/miscOptimized'
import { queryKeys } from '@/api/queryKeys'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { queryConfigs } from '@/utils/reactQueryConfig'
import { readRetryTwice } from '@/utils/queryRetryPolicy'

/** Localized card metadata outside the catalog uses the same country-only
 * cache key, independently of locale. Never load the full catalog filters. */
export function useCountryDictionary(enabled: boolean, purpose: 'labels' | 'identity' = 'labels') {
  const locale = useLocaleRevision()
  const query = useQuery({
    queryKey: queryKeys.countriesForSearch(),
    queryFn: ({ signal }) => fetchFiltersCountryOptimized({ signal }),
    ...queryConfigs.static,
    enabled: enabled && (purpose === 'identity' || locale !== 'ru'),
    retry: readRetryTwice,
  })
  return { countries: query.data, locale }
}
