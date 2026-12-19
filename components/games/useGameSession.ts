import { useRef, useState } from 'react'

import { selectGameRecord, useGameProgressStore } from '@/stores/gameProgressStore'

/** Раунд одного занятия одного владельца; `edition` — `gameEditionKey` загруженного содержания. */
export type GameSessionScope = { owner: string; key: string; edition: string }

/** Сохранённый раунд этой редакции; раунд другой редакции не восстанавливается. */
export function readGameRound(scope: GameSessionScope): unknown {
  const record = selectGameRecord(scope.owner, scope.key)(useGameProgressStore.getState())
  return record?.edition === scope.edition ? record.round : undefined
}

/**
 * Раунд игры в `gameProgressStore`. Компонент раунда монтируется только с готовым
 * владельцем (`useGameProgressOwner`) и с ключом по редакции: первый рендер уже
 * читает сохранённый раунд, а смена редакции начинает раунд заново.
 */
export function useGameSession<T>(
  scope: GameSessionScope,
  decode: (stored: unknown) => T | null,
  initial: () => T,
) {
  const [value, setValue] = useState(() => decode(readGameRound(scope)) ?? initial())
  const current = useRef(value)

  const update = (advance: (previous: T) => T) => {
    const next = advance(current.current)
    if (next === current.current) return
    current.current = next
    // Сохраняем на самом переходе: перезагрузка сразу после хода его не теряет.
    useGameProgressStore.getState().saveRound(scope.owner, scope.key, scope.edition, next)
    setValue(next)
  }

  /** Факт завершения: переживает новый раунд и смену редакции. */
  const complete = (score: number | null) => {
    useGameProgressStore.getState().completeGame(scope.owner, scope.key, scope.edition, score, new Date().toISOString())
  }

  return [value, update, complete] as const
}
