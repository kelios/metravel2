import { useMemo, useRef } from 'react'

import { trackGameComplete, trackGameStart, type GameKind, type GameSource } from '@/utils/gameAnalytics'

type GameRef = { activityId: string; kind: GameKind; source: GameSource }

/**
 * Один раунд игры для воронки #4265: `game_start` — на первом ходе игрока в
 * смонтированном раунде (`resumed` — раунд восстановлен из сохранённого прогресса), `game_complete`
 * — на переходе к итогу, `restart()` — новый раунд того же игрока (`replay`).
 */
export function useGameRunAnalytics(game: GameRef, edition: string, restored: boolean, replayed=false) {
  const run = useRef({ startedAt: null as number | null, resumed: restored, replay: replayed })
  const current = useRef(game)
  current.current = game

  return useMemo(() => ({
    move() {
      if (run.current.startedAt !== null) return
      run.current.startedAt = Date.now()
      trackGameStart(current.current, edition, run.current.resumed)
    },
    complete(result: { score?: number; total?: number }) {
      const { startedAt, replay } = run.current
      trackGameComplete(current.current, { edition, ...result, durationMs: startedAt === null ? 0 : Date.now() - startedAt, replay })
    },
    restart() {
      run.current = { startedAt: null, resumed: false, replay: true }
    },
  }), [edition])
}
