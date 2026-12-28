// A tab-local display hint, never a session/owner/progress source of truth.
// The sole value is an already public route path, not an account identifier,
// private storage key, cursor or answers. No growth with visited quests.
const KEY = 'metravel:quest-account-presentation:v1'

export function hasQuestAccountPresentation(path: string | null): boolean {
  if (!path || typeof window === 'undefined') return false
  try { return window.sessionStorage.getItem(KEY) === path } catch { return false }
}

export function recordQuestAccountPresentation(path: string | null): void {
  if (typeof window === 'undefined') return
  try {
    if (path) window.sessionStorage.setItem(KEY, path)
    else window.sessionStorage.removeItem(KEY)
  } catch { /* Optional display hint; normal guest/verified-owner flows remain available. */ }
}
