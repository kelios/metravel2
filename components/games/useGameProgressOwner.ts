import { useEffect, useState } from 'react'

import { useAuthStore } from '@/stores/authStore'
import { buildGameOwnerKey, GAME_GUEST_OWNER, useGameProgressStore } from '@/stores/gameProgressStore'
import { takeLegacyGameProgress } from '@/utils/games/legacyGameProgress'

/** Перед первым чтением: старые ключи браузера — гостю, гостевой прогресс — аккаунту. */
function settleGameProgress(owner: string): void {
  const store = useGameProgressStore.getState()
  const legacy = takeLegacyGameProgress()
  if (legacy) store.mergeOwner(GAME_GUEST_OWNER, legacy)
  if (owner !== GAME_GUEST_OWNER) store.adoptGuest(owner)
}

/**
 * Владелец прогресса игр, когда его можно читать и писать, иначе `null`.
 *
 * `null` держится до монтирования (сервер и первый клиентский рендер `/games`
 * одинаково видят «прогресса ещё нет» — гидрация не расходится), до готовности
 * auth и до асинхронной гидрации persist на native. Экран раунда монтируется
 * только с владельцем и читает стор синхронно в первом рендере — без мигания
 * пустым раундом. Смена аккаунта проходит через `null`: раунд перемонтируется
 * с прогрессом нового владельца.
 */
export function useGameProgressOwner(): string | null {
  const authOwner = useAuthStore(buildGameOwnerKey)
  const [readyOwner, setReadyOwner] = useState<string | null>(null)

  useEffect(() => {
    if (!authOwner) return
    let active = true
    const settle = () => {
      if (!active) return
      active = false
      settleGameProgress(authOwner)
      setReadyOwner(authOwner)
    }
    const { persist } = useGameProgressStore
    const unsubscribe = persist.onFinishHydration(settle)
    if (persist.hasHydrated()) settle()
    return () => {
      active = false
      unsubscribe()
    }
  }, [authOwner])

  const owner = authOwner !== null && readyOwner === authOwner ? readyOwner : null

  // #4404: прогресс аккаунта синхронизируется с сервером, пока открыт игровой экран.
  // Движок подгружается лениво и только для аккаунта: гость запросов не делает, а
  // модуль не попадает ни в стартовый бандл, ни в чанк статьи с заданиями маршрута.
  useEffect(() => {
    if (!owner || owner === GAME_GUEST_OWNER) return
    let active = true
    let release: (() => void) | undefined
    Promise.resolve(import('@/utils/games/gameProgressSync'))
      .then(({ acquireGameProgressSync }) => {
        if (active) release = acquireGameProgressSync(owner)
      })
      .catch(() => undefined)
    return () => {
      active = false
      release?.()
    }
  }, [owner])

  return owner
}
