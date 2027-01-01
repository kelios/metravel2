import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { questPlayerGeneration, useQuestPlayerGeneration } from '@/hooks/useQuestSessionGeneration'
import { canReadPublicAsGuest, isAuthTransitionBlocked } from '@/utils/authTransition'
import { isInitialGuestVerification } from '@/stores/authStore'
import { buildQuestProgressStorageKey, questKeyFromProgressStorageKey } from '@/utils/questProgressStorage'
import { clearQuestUpgradeDrafts } from '@/utils/questUpgradeDraft'
import { QuestPlaySession, type QuestPlayIdentity } from './questPlaySession'
import { questCooldownRegistry, type QuestCooldownController } from './questCooldownRegistry'

const useCommitLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

type RemoteReset = { storageKey: string; endedId: number }

/** A suspended render may be abandoned. Only commit may retire the mounted
 * session, clear the preceding owner's pauses or publish a new controller. */
export function useCommittedQuestPlaySession(identity: QuestPlayIdentity, revision: number, remoteReset?: RemoteReset) {
  const [storageKey, questId, resetEpoch, generation = ''] = identity
  const playSession = useMemo(
    () => new QuestPlaySession([storageKey, questId, resetEpoch, generation], revision),
    [storageKey, questId, resetEpoch, generation, revision],
  )
  const [, refreshPlaySession] = useState(0)
  const playSessionRef = useRef<QuestPlaySession | null>(null)
  const mountedPlayRef = useRef(false)
  const resetIntentRef = useRef<object | null>(null)
  const scope = useMemo(
    () => ({
      generation,
      storageKey,
      questId,
      candidate: questCooldownRegistry.candidate(generation, storageKey, questId),
    }),
    [generation, storageKey, questId],
  )
  const [lease, setLease] = useState<{ scope: typeof scope; controller: QuestCooldownController } | null>(null)
  const cooldown = lease?.scope === scope ? lease.controller : scope.candidate

  useCommitLayoutEffect(() => {
    const previous = playSessionRef.current
    if (previous !== playSession) {
      if (previous && !previous.matches(playSession.identity)) resetIntentRef.current = null
      if (previous && playSession.inheritGuestPostponements(previous)) refreshPlaySession((value) => value + 1)
      previous?.retire()
      playSessionRef.current = playSession
    }
    mountedPlayRef.current = true
    // StrictMode/Suspense can reconnect the same session. Block commands on
    // disconnect, but only clear state when a replacement actually commits.
    return () => {
      mountedPlayRef.current = false
    }
  }, [playSession])

  const appliedReset = useRef<RemoteReset | undefined>(undefined)
  useCommitLayoutEffect(() => {
    const controller = questCooldownRegistry.get(scope.generation, scope.storageKey, scope.questId, scope.candidate)
    if (controller !== scope.candidate) setLease({ scope, controller })
    if (remoteReset?.storageKey === scope.storageKey && appliedReset.current !== remoteReset) {
      appliedReset.current = remoteReset
      controller.clear()
      // Stage before the new card's passive read. The draft queue keeps a
      // failed clear in memory and retries it on the next access.
      void clearQuestUpgradeDrafts(scope.storageKey).catch(() => undefined)
    }
    return controller.retain()
  }, [scope, remoteReset])
  return { playSession, playSessionRef, mountedPlayRef, resetIntentRef, cooldown, refreshPlaySession }
}

export function useQuestPlaySession(storageKey: string, questId: string, epoch: number, guestMode: boolean, remoteReset?: RemoteReset, introAvailable = false) {
  const generation = useQuestPlayerGeneration()
  const [revision, renew] = useState(0)
  const { playSession, playSessionRef, mountedPlayRef, resetIntentRef, cooldown, refreshPlaySession } =
    useCommittedQuestPlaySession([storageKey, questId, epoch, generation], revision, remoteReset)
  // Suspense disconnects layout effects while retaining the mounted game.
  // An actual unmount also cancels the local reset that owns this intent.
  useEffect(() => () => { resetIntentRef.current = null }, [resetIntentRef])
  const currentOwner = useCallback(
    () => mountedPlayRef.current && generation === questPlayerGeneration(),
    [generation, mountedPlayRef],
  )
  const isPlaySessionCurrent = useCallback(
    () => currentOwner() && playSessionRef.current === playSession && playSession.active &&
      (!isAuthTransitionBlocked() || (guestMode && canReadPublicAsGuest())),
    [currentOwner, guestMode, playSession, playSessionRef],
  )

  // #1484: a local Start can precede the initial owner proof. All other
  // commands, including the first answer and reset, still use the barrier.
  const canStartGuestIntro = useCallback(
    () => Platform.OS === 'web' && guestMode && introAvailable && currentOwner() &&
      playSessionRef.current === playSession && playSession.active && isInitialGuestVerification() &&
      storageKey === buildQuestProgressStorageKey(questKeyFromProgressStorageKey(storageKey), { isAuthenticated: false }),
    [currentOwner, guestMode, introAvailable, playSession, playSessionRef, storageKey],
  )

  const resetSession = useCallback(
    async (
      resetProgress: () => Promise<{ serverDeletionPending: Promise<boolean> }>,
      onLocalReset: () => void,
      onServerResult: (pending: boolean) => void,
      onFailure: (error: unknown) => void,
    ) => {
      if (!isPlaySessionCurrent()) return
      const intent = {}
      resetIntentRef.current = intent
      const ownsReset = () => resetIntentRef.current === intent && generation === questPlayerGeneration()
      const current = () => mountedPlayRef.current && ownsReset()
      playSession.retire()
      try {
        await clearQuestUpgradeDrafts(storageKey)
        if (!ownsReset()) return
        if (!mountedPlayRef.current) {
          // No dispatch from a hidden screen. Restore commands on reconnect.
          resetIntentRef.current = null
          renew((value) => value + 1)
          return
        }
        const { serverDeletionPending } = await resetProgress()
        if (!ownsReset()) return
        cooldown.clear()
        renew((value) => value + 1)
        onLocalReset()
        // Do not hold the next game or the reset action on a remote timeout.
        void serverDeletionPending
          .then(
            (pending) => {
              if (current()) onServerResult(pending)
            },
            (error) => {
              if (current()) onFailure(error)
            },
          )
          .finally(() => {
            if (resetIntentRef.current === intent) resetIntentRef.current = null
          })
      } catch (error) {
        if (!ownsReset()) return
        // Local I/O failed. Remount an active card so the player can retry.
        if (playSessionRef.current === playSession) renew((value) => value + 1)
        resetIntentRef.current = null
        if (mountedPlayRef.current) onFailure(error)
      }
    },
    [cooldown, generation, isPlaySessionCurrent, mountedPlayRef, playSession, playSessionRef, resetIntentRef, storageKey],
  )

  const postpone = useCallback(
    (stepId: string) => {
      if (isPlaySessionCurrent() && playSession.postpone(stepId)) refreshPlaySession((value) => value + 1)
    },
    [isPlaySessionCurrent, playSession, refreshPlaySession],
  )

  return { playSession, cooldown, isPlaySessionCurrent, canStartGuestIntro, resetSession, postpone }
}
