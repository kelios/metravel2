import { useEffect } from 'react'

import { useAuthStore } from '@/stores/authStore'
import { isAuthTransitionBlocked } from '@/utils/authTransition'
import type { ClearPrivateShares } from '@/utils/routeExport/routeFilePolicy'

/** Файловый SDK грузится, только когда есть что убирать. */
async function clear(scope: Parameters<ClearPrivateShares>[0]): Promise<void> {
  const { clearPrivateShares } = await import('@/utils/routeExport/shareRouteFile')
  await clearPrivateShares(scope)
}

/**
 * Личный архив, переданный через share-лист, не переживает своего владельца в
 * кэше устройства (#4705). Временная маска владельца выходом не считается.
 *
 * Прежний владелец процесса при холодном старте неизвестен, поэтому первый
 * подтверждённый гость убирает всё, а первый вошедший — только просроченное:
 * свежий файл получатель мог ещё не дочитать.
 */
export function usePrivateShareRetirement(): void {
  useEffect(() => {
    let settled: string | null | undefined
    const settle = ({ authReady, isAuthenticated, userId }: ReturnType<typeof useAuthStore.getState>) => {
      if (!authReady || isAuthTransitionBlocked()) return
      const owner = isAuthenticated ? userId : null
      if (owner === settled) return
      const keepsFresh = settled === undefined && owner !== null
      settled = owner
      void clear(keepsFresh ? 'expired' : 'all').catch(() => undefined)
    }
    settle(useAuthStore.getState())
    return useAuthStore.subscribe(settle)
  }, [])
}
