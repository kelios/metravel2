import { apiClient } from '@/api/client'
import { ApiError } from '@/api/clientErrors'
import { handleQuestBundleFailure, withQuestBundleValidation } from '@/services/offline/questBundleDenial'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import { withQuestLang } from '@/api/questContentLocale'
import type { ApiQuestBundle, ApiQuestProgress } from '@/api/questTypes'
import { adaptBundle } from '@/utils/questAdapters'
import { isQuestProgressRunEnded } from '@/utils/questProgressMerge'
import { pauseQuestProgressForUpgrade, questProgressUpgradeRequired } from '@/utils/questProgressQueue'
import { questResumeEdition, readUnfinishedQuest, resumeOwnerId, type ResumeOwner } from '@/utils/lastUnfinishedQuest'

/** No offline fallback, auth replay or progress creation for the optional offer. */
export async function verifyUnfinishedQuest(
  owner: ResumeOwner,
  locale: string,
  signal: AbortSignal,
  current: () => boolean,
) {
  const expected = resumeOwnerId(owner)
  const beforeFetch = () => {
    if (signal.aborted || !current() || (expected !== null && questProgressUpgradeRequired(expected))) {
      throw Object.assign(new Error('Quest resume unavailable'), { name: 'AbortError' })
    }
  }
  try {
    beforeFetch()
    const local = await readUnfinishedQuest(owner)
    if (!local) return null
    beforeFetch()
    const slug = encodeURIComponent(local.questId)
    const path = withQuestLang(`/quests/by-quest-id/${slug}/`, locale)
    const options = { method: 'GET', cache: 'no-store', signal, beforeFetch } as const
    const bundle = await withQuestBundleValidation(local.questId, async (validation) => {
      try {
        beforeFetch()
        const raw = await apiClient.request<ApiQuestBundle>(path, {
          ...options,
          ...(owner === 'guest' ? { skipAuth: true } : { scopedMutation: true }),
        })
        beforeFetch()
        const adapted = adaptBundle(raw)
        await validation.live(adapted.questId, beforeFetch)
        return adapted
      } catch (error) {
        // Scoped dispatch can reject locally before fetch. HTTP errors carry
        // response data, including an empty string when the body was empty.
        const missingToken = owner !== 'guest' && error instanceof ApiError && error.status === 401 && error.data === undefined
        if (missingToken || signal.aborted || !current() || (error as Error | null)?.name === 'AbortError') {
          await validation.transient()
        } else {
          await handleQuestBundleFailure(validation, error)
        }
        throw error
      }
    })
    beforeFetch()
    if (
      bundle.questId !== local.questId ||
      String(bundle.city?.id) !== local.cityId ||
      !bundle.title?.trim() ||
      (bundle.storageKey ?? bundle.questId) !== local.storageBase ||
      questResumeEdition(bundle) !== local.edition ||
      bundle.isCompletedByMe
    )
      return null

    // The local copy can predate the first successful save (serverId=0).
    // Bind this offer to the verified row without updating stored progress.
    let verifiedServerId = local.serverId
    if (expected !== null) {
      let remote: ApiQuestProgress
      try {
        remote = await apiClient.request<ApiQuestProgress>(`/quest-progress/quest/${slug}/`, {
          ...options,
          scopedMutation: true,
          headers: expectedOwnerHeaders(expected),
        })
      } catch (error) {
        // A concurrent pause for another quest must not swallow this package's denial.
        if (!signal.aborted && current()) pauseQuestProgressForUpgrade(expected, error, local.questId)
        return null
      }
      beforeFetch()
      if (
        !remote ||
        !Number.isSafeInteger(remote.id) ||
        remote.id <= 0 ||
        !Number.isSafeInteger(remote.user) ||
        String(remote.user) !== expected ||
        remote.quest !== bundle.id ||
        remote.completed !== false ||
        remote.early_finish !== false ||
        isQuestProgressRunEnded(local, remote.id)
      )
        return null
      verifiedServerId = remote.id
    }
    const latest = await readUnfinishedQuest(owner)
    beforeFetch()
    if (
      !latest ||
      latest.savedAt !== local.savedAt ||
      latest.questId !== local.questId ||
      latest.edition !== local.edition ||
      latest.serverId !== local.serverId
    )
      return null
    return { record: { ...local, serverId: verifiedServerId }, title: bundle.title }
  } catch {
    return null
  }
}
