import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'expo-router'

import { buildLoginHref } from '@/utils/authNavigation'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { trackRegisterCtaClicked } from '@/utils/growthFunnelAnalytics'
import {
  clearGuestQuestProgress,
  claimGuestQuestProgress,
  clearGuestQuestClaim,
  GUEST_QUEST_FREE_STEPS,
  loadGuestQuestProgress,
  saveGuestQuestProgress,
  type GuestQuestProgress,
} from '@/utils/guestQuestProgress'
import { getQuestProgressScopeKey, getNoQuestProgressScope, subscribeQuestProgressScope, tryCaptureQuestProgressScope } from '@/utils/questProgressScope'
import { captureQuestProgressRun, QuestProgressResetRetired } from '@/utils/questProgressResetLease'
import {
  countAnsweredSteps,
  normalizeQuestProgressSnapshot,
} from '@/utils/questProgressMerge'
import {
  pushQuestProgressSnapshot,
  enqueueQuestProgress,
  flushQuestProgressQueue,
} from '@/utils/questProgressQueue'
import { useAuthStore } from '@/stores/authStore'

type GuestProgressPayload = {
  currentIndex: number
  unlockedIndex: number
  answers: Record<string, string>
  attempts: Record<string, number>
  hints: Record<string, boolean>
  showMap: boolean
  completed?: boolean
  skipped?: Record<string, boolean>
  earlyFinish?: boolean
  updatedAt?: number
  answeredAt?: Record<string, number>
}

type UseGuestQuestFlowParams = {
  questId: string
  cityId: string
  isAuthenticated: boolean
  /** Готовность quest bundle — миграцию запускаем только когда есть данные */
  enabled: boolean
}

/**
 * Гостевой поток квеста: локальное хранение прогресса (AsyncStorage, без токена),
 * загрузка стартового прогресса для гостя, переход на /login|/registration с
 * redirect обратно, и одноразовая миграция локального прогресса в аккаунт после
 * логина (withQuestProgress + updateProgress), затем очистка локального.
 */
export function useGuestQuestFlow({ questId, cityId, isAuthenticated, enabled }: UseGuestQuestFlowParams) {
  const router = useRouter()
  const [guestInitial, setGuestInitial] = useState<GuestQuestProgress | null | undefined>(undefined)
  const accountId = useAuthStore((state) => state.userId)
  const scopeKey = useSyncExternalStore(subscribeQuestProgressScope, getQuestProgressScopeKey, getNoQuestProgressScope)
  const migrationKey = isAuthenticated && enabled && questId && scopeKey
    ? JSON.stringify([scopeKey, questId])
    : null
  const [settledMigrationKey, setSettledMigrationKey] = useState<string | null>(null)

  const redirectPath = questId && cityId ? `/quests/${cityId}/${questId}` : '/quests'

  // Загрузка гостевого прогресса (один раз, пока не залогинен).
  useEffect(() => {
    if (isAuthenticated || !enabled || !questId) {
      setGuestInitial(null)
      return
    }
    let cancelled = false
    void loadGuestQuestProgress(questId).then((progress) => {
      if (!cancelled) setGuestInitial(progress)
    })
    return () => {
      cancelled = true
    }
  }, [enabled, isAuthenticated, questId])

  const persistGuestProgress = useCallback(
    (data: GuestProgressPayload) => {
      if (!questId) return
      void saveGuestQuestProgress(questId, {
        currentIndex: data.currentIndex,
        unlockedIndex: data.unlockedIndex,
        answers: data.answers,
        attempts: data.attempts,
        hints: data.hints,
        showMap: data.showMap,
        completed: data.completed,
        skipped: data.skipped,
        earlyFinish: data.earlyFinish,
        updatedAt: data.updatedAt,
        answeredAt: data.answeredAt,
      })
    },
    [questId],
  )

  // «Сбросить» у гостя: визард чистит свою копию, а сид пустого состояния
  // помечен согласованным и в `persistGuestProgress` не уходит. Гостевая копия
  // стирается здесь, иначе повторное открытие слило бы старые ответы обратно,
  // а миграция после входа унесла бы их на сервер (#2047). `false` — удаления
  // на сервере, которое ждёт сети, у гостя нет.
  const resetGuestProgress = useCallback(async (): Promise<boolean> => {
    if (!questId) return false
    await clearGuestQuestProgress(questId)
    setGuestInitial(null)
    return false
  }, [questId])

  const goToLogin = useCallback(() => {
    queueAnalyticsEvent('quest_guest_gate_login_click', { quest_id: questId, city: cityId })
    router.push(buildLoginHref({ redirect: redirectPath, intent: 'quest' }) as never)
  }, [cityId, questId, redirectPath, router])

  const goToRegister = useCallback(() => {
    queueAnalyticsEvent('quest_guest_gate_register_click', { quest_id: questId, city: cityId })
    trackRegisterCtaClicked({ source: 'quest_guest_gate', intent: 'quest', authState: 'guest' })
    const href = `/registration?redirect=${encodeURIComponent(redirectPath)}&intent=quest`
    router.push(href as never)
  }, [cityId, questId, redirectPath, router])

  // Миграция локального прогресса в аккаунт после логина.
  useEffect(() => {
    if (!isAuthenticated) {
      setSettledMigrationKey(null)
      return
    }
    if (!migrationKey || migrationKey === settledMigrationKey) return
    const scope = tryCaptureQuestProgressScope(accountId, scopeKey)
    if (!scope) return
    let active = true
    const run = captureQuestProgressRun(scope.owner, questId)
    const usable = () => active && scope.isCurrent() && run.isCurrent()
    void (async () => {
      // The exact unclaimed record becomes private to this owner before the
      // first server await. An account switch cannot offer it to another user.
      const claim = await claimGuestQuestProgress(questId, scope.owner, usable)
      if (!claim || !usable()) return
      const guestProgress = claim.progress
      if (!countAnsweredSteps(guestProgress.answers)) {
        await clearGuestQuestClaim(questId, scope.owner, claim.id, usable)
        return
      }
      try {
        await pushQuestProgressSnapshot(questId, normalizeQuestProgressSnapshot(guestProgress), scope, run)
        if (!usable()) return
        await clearGuestQuestClaim(questId, scope.owner, claim.id, usable)
        if (usable()) queueAnalyticsEvent('quest_guest_progress_migrated', {
          quest_id: questId, answered: countAnsweredSteps(guestProgress.answers), source: 'local',
        })
      } catch (error) {
        if (error instanceof QuestProgressResetRetired || !run.isCurrent()) return
        // The captured owner can recover later. Do not clear the claim on a
        // stale lifetime or a failed transfer. Queue retries are same-owner.
        if (usable()) {
          const persisted = await enqueueQuestProgress(questId, normalizeQuestProgressSnapshot(guestProgress), scope.owner, run)
          if (persisted) await clearGuestQuestClaim(questId, scope.owner, claim.id, usable)
          if (usable()) void flushQuestProgressQueue()
        }
      }
    })().catch(error => {
      if (usable()) require('@/utils/logger').devError('Guest quest progress claim failed, local copy kept:', error)
    }).finally(() => {
      if (active && scope.isCurrent()) setSettledMigrationKey(migrationKey)
    })
    return () => { active = false }
  }, [accountId, isAuthenticated, migrationKey, questId, settledMigrationKey, scopeKey])

  return {
    guestInitial,
    migrationPending: migrationKey !== null && settledMigrationKey !== migrationKey,
    guestReady: guestInitial !== undefined,
    guestFreeSteps: GUEST_QUEST_FREE_STEPS,
    persistGuestProgress,
    resetGuestProgress,
    goToLogin,
    goToRegister,
  }
}
