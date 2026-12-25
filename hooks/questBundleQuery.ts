import { useQuery, type QueryFunctionContext } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { asQuestUpgradeError, isAuthoritativeQuestBundleDenial, QuestClientUpgradeRequiredError } from '@/api/questProtocol'
import type { ApiQuestBundle } from '@/api/questTypes'
import { retireQuestBundleQueries } from '@/services/offline/questBundleDenial'
import { getQuestContentLocale } from '@/api/questContentLocale'
import { waitForQuestsCatalogCredentials } from '@/api/questsCatalogInvalidation'
import { QUESTS_LIST_GC_TIME, QUESTS_LIST_STALE_TIME } from '@/hooks/questsListCachePolicy'
import { useQuestContentLocale } from '@/hooks/useQuestContentLocale'

/**
 * One raw bundle for the route, breadcrumbs and rating/completion/pioneer.
 * The key and the request share one `locale` (#2197): the key cannot hold one
 * language while the request asks for another.
 */
export function questBundleQueryOptions(
  questId: string | null | undefined,
  locale: string = getQuestContentLocale(),
) {
  return {
    queryKey: queryKeys.questBundle(questId, locale),
    queryFn: async ({ client, signal }: QueryFunctionContext) => {
      await waitForQuestsCatalogCredentials(client, signal)
      const { fetchQuestByQuestId } = await import('@/api/quests')
      try {
        return await fetchQuestByQuestId(questId!, { persistOffline: false, signal, locale })
      } catch (error) {
        if (signal.aborted || !isAuthoritativeQuestBundleDenial(error)) throw error
        const key = queryKeys.questBundle(questId, locale)
        // TanStack retains old data after a refetch failure by default. Retire
        // that exact address; do not allow other observers/metadata to use it.
        const cached = client.getQueryData<ApiQuestBundle>(key)
        const query = client.getQueryCache().find({ queryKey: key, exact: true })
        const priorUpgrade = asQuestUpgradeError(query?.state.error)
        retireQuestBundleQueries(client, questId!, error, key)
        const upgrade = asQuestUpgradeError(error)
        // The only retained metadata is the public quest's local storage base,
        // never the stale bundle, answer keys or personal status.
        if (upgrade) throw new QuestClientUpgradeRequiredError(upgrade.data, cached?.storage_key ?? upgrade.draftStorageBase ?? priorUpgrade?.draftStorageBase)
        throw error
      }
    },
    enabled: Boolean(questId),
    // The API reads the durable bundle itself when transport is unavailable.
    networkMode: 'always',
    staleTime: QUESTS_LIST_STALE_TIME,
    gcTime: QUESTS_LIST_GC_TIME,
    retry: false,
  } as const
}

export function useQuestBundleQuery(questId: string | undefined, routeLocale?: string) {
  const activeLocale = useQuestContentLocale()
  return useQuery(questBundleQueryOptions(questId, routeLocale ?? activeLocale))
}
