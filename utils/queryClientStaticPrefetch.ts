import type { QueryClient } from '@tanstack/react-query'
import * as dictionary from '@/utils/pointCategoryDictionaryQuery'
import { prefetchStaticPointCategories } from '@/utils/reactQueryConfig'

// Compatibility source helper for existing direct callers/tests. The live
// idle callback imports the dictionary itself, so this is not a web entry.
export { shouldPrefetchTravelStatics } from '@/utils/staticPrefetchRoutes'

/** One shared prefetch implementation; normalized dictionary, locale and TTL. */
export function runStaticQueryClientPrefetch(client: QueryClient) {
  return prefetchStaticPointCategories(client, dictionary)
}
