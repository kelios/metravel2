import { useLayoutEffect, useMemo, useRef } from 'react'

import { useAuthStore } from '@/stores/authStore'
import { questSessionGeneration } from '@/hooks/useQuestSessionGeneration'
import { isAuthTransitionBlocked } from '@/utils/authTransition'
import {
  forgetUnfinishedQuest,
  questResumeEdition,
  recordUnfinishedQuest,
  resolveResumeOwner,
} from '@/utils/lastUnfinishedQuest'
import type { ResumeProgressCallbacks, ResumeProgressInput } from './unfinishedQuestProgress.types'

/** Keep the progress callbacks stable across focus, bundle and locale refreshes.
 * A new callback itself causes the wizard to save the current snapshot. */
export function useUnfinishedQuestProgress(input: ResumeProgressInput): ResumeProgressCallbacks {
  const { bundle, isAuthenticated, userId, questId, onProgressChange, onProgressReset } = input
  const owner = resolveResumeOwner(true, isAuthenticated, userId)
  const identity = useMemo(
    () =>
      bundle && questId && bundle.questId === questId && bundle.city?.id
        ? {
            cityId: String(bundle.city.id),
            questId,
            storageBase: bundle.storageKey ?? questId,
            edition: questResumeEdition(bundle),
          }
        : null,
    [bundle, questId],
  )
  const session = useMemo(() => ({ owner, questId }), [owner, questId])
  const view = useRef<{ session: typeof session; identity: typeof identity; focused: boolean } | null>(null)
  useLayoutEffect(() => {
    view.current = { session, identity, focused: input.focused }
    return () => {
      view.current = null
    }
  }, [session, identity, input.focused])

  return useMemo<ResumeProgressCallbacks>(() => {
    const remember = (data?: Parameters<ResumeProgressCallbacks['onProgressChange']>[0]) => {
      const currentView = view.current
      if (!owner || currentView?.session !== session || !currentView.identity || !currentView.focused) return
      const generation = questSessionGeneration()
      const current = () => {
        const auth = useAuthStore.getState()
        return (
          !isAuthTransitionBlocked() &&
          generation === questSessionGeneration() &&
          resolveResumeOwner(auth.authReady, auth.isAuthenticated, auth.userId) === owner
        )
      }
      if (data) void recordUnfinishedQuest(owner, currentView.identity, data, current)
      else void forgetUnfinishedQuest(owner, currentView.identity, current)
    }
    return {
      onProgressChange(data) {
        if (view.current?.session !== session) return
        onProgressChange(data)
        remember(data)
      },
      onProgressReset(id) {
        if (view.current?.session !== session) return
        const result = onProgressReset(id)
        remember()
        return result
      },
    }
  }, [session, owner, onProgressChange, onProgressReset])
}
