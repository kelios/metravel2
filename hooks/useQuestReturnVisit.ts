// Возврат после финиша (#1484): одно событие на прохождение, когда игрок
// снова открывает квесты через заметный промежуток после финала.

import { useEffect, useRef, useSyncExternalStore } from 'react'

import { trackReturnVisitAfterFinish } from '@/utils/questRetentionAnalytics'
import { useAuthStore } from '@/stores/authStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { cancelQuestReturnReminder } from '@/services/questReturnReminder'
import {
  clearQuestFinishRecord,
  evaluateReturnVisit,
  markReturnVisitReported,
  readQuestFinishRecord,
  questRetentionOwnerId,
} from '@/utils/questReturnVisit'

/**
 * Вешается на экраны каталога квестов. Читает локальную отметку последнего
 * финиша и ровно один раз докладывает возврат; протухшую (за окном 30 дней)
 * запись убирает, чтобы она не висела вечно.
 */
export function useQuestReturnVisit(): void {
  const userId = useAuthStore((state) => state.userId)
  const authReady = useAuthStore(state => state.authReady)
  const revision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0)
  const ownerId = questRetentionOwnerId(userId)
  const checkedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!authReady || isAuthTransitionBlocked() || checkedRef.current === ownerId) return

    let cancelled = false
    const current = () => !cancelled && !isAuthTransitionBlocked() && revision === getAuthTransitionRevision()
      && questRetentionOwnerId(useAuthStore.getState().userId) === ownerId
    void (async () => {
      const record = await readQuestFinishRecord(ownerId)
      if (!current()) return
      if (!record) { checkedRef.current = ownerId; return }

      const decision = evaluateReturnVisit(record, Date.now())
      if (decision.expired) {
        await cancelQuestReturnReminder(ownerId, record.questId, current)
        if (!current()) return
        await clearQuestFinishRecord(ownerId, current)
        if (current()) checkedRef.current = ownerId
        return
      }
      if (!decision.report) { checkedRef.current = ownerId; return }

      checkedRef.current = ownerId
      trackReturnVisitAfterFinish({
        questId: record.questId,
        cityId: record.cityId ?? null,
        daysSinceFinish: decision.daysSinceFinish,
      })
      await cancelQuestReturnReminder(ownerId, record.questId, current)
      if (current()) await markReturnVisitReported(record)
    })()

    return () => {
      cancelled = true
    }
  }, [authReady, ownerId, revision])
}
