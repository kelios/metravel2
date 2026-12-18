const DAY_FIELD = 'metravelAdventDay'
const STORAGE_PREFIX = 'metravel:advent-history-day:v1:'

function historyRecord(): Record<string, unknown> {
  const state: unknown = window.history.state
  return state && typeof state === 'object' && !Array.isArray(state) ? state as Record<string, unknown> : {}
}

const entryKey = (state: Record<string, unknown>) =>
  typeof state.id === 'string' ? STORAGE_PREFIX + state.id : null

/** Expo can recreate {id} when translating a Back entry; preserve the marker by that same entry ID. */
export function replaceAdventHistoryDay(day: string | null): void {
  const state = { ...historyRecord() }
  const url = new URL(window.location.href)
  if (day === null) {
    delete state[DAY_FIELD]
    url.searchParams.delete('day')
  } else {
    state[DAY_FIELD] = day
    url.searchParams.set('day', day)
  }
  window.history.replaceState(state, '', url)
  const key = entryKey(state)
  if (!key) return
  try {
    if (day === null) window.sessionStorage.removeItem(key)
    else window.sessionStorage.setItem(key, day)
  } catch { /* The browser entry marker remains usable without storage. */ }
}

export function isRestorableAdventHistoryDay(day: string): boolean {
  const state = historyRecord()
  if (state[DAY_FIELD] === day) return true
  const key = entryKey(state)
  if (!key) return false
  try { return window.sessionStorage.getItem(key) === day } catch { return false }
}
