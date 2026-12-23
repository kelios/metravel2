/** Browser-local worksheet data, isolated by the owner/edition key supplied by the caller. */
export function readWorksheetStorage(key: string): string | null {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key) }
  catch { return null }
}
export function writeWorksheetStorage(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined') return false
    window.localStorage.setItem(key, value)
    return true
  } catch { return false }
}
export function subscribeWorksheetStorage(key: string, callback: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  const changed = (event: StorageEvent) => { if (event.key === key || event.key === null) callback() }
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}
