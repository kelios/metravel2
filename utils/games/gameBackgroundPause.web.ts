/** Browser timer pauses synchronously when the page is hidden or leaves the active document. */
export function subscribeGameBackgroundPause(pause: () => void): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => undefined
  const changed = () => { if (document.visibilityState === 'hidden') pause() }
  document.addEventListener('visibilitychange', changed)
  window.addEventListener('pagehide', pause)
  changed()
  return () => {
    document.removeEventListener('visibilitychange', changed)
    window.removeEventListener('pagehide', pause)
  }
}
