import { useRef, useState } from 'react'

import { readGameSession, writeGameSession, type GameSessionScope } from './gameSessionStorage'

/** Round components only mount after web hydration and are keyed by edition. */
export function useGameSession<T>(
  scope: GameSessionScope,
  decode: (stored: unknown) => T | null,
  initial: () => T,
) {
  const [value, setValue] = useState(() => decode(readGameSession(scope)) ?? initial())
  const current = useRef(value)

  const update = (advance: (previous: T) => T) => {
    const next = advance(current.current)
    if (next === current.current) return
    current.current = next
    // Save on the actual transition so that an immediate refresh also works.
    writeGameSession(scope, next)
    setValue(next)
  }

  return [value, update] as const
}
