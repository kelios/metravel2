/** Guest game progress belongs to this tab, not an account or a request. */
type GameKind = 'quiz' | 'deck-round' | 'deck-view'
export type GameSessionScope = { kind: GameKind; id: string; edition: string }

function storageKey({ kind, id }: GameSessionScope): string {
  return `metravel:games:v1:${kind}:${id}`
}

export function asGameRecord(value: unknown): Record<string, unknown> | null {
  return !!value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

export function readGameSession(scope: GameSessionScope): unknown {
  if (typeof window === 'undefined') return undefined
  try {
    const raw = window.sessionStorage.getItem(storageKey(scope))
    const entry = raw ? asGameRecord(JSON.parse(raw)) : null
    return entry?.edition === scope.edition ? entry?.value : undefined
  } catch {
    return undefined
  }
}

export function writeGameSession<T>(scope: GameSessionScope, value: T): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(storageKey(scope), JSON.stringify({ edition: scope.edition, value }))
  } catch {
    // Storage can be denied; the mounted game remains playable.
  }
}
