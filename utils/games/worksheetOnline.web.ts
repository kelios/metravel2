import { onlineManager } from '@tanstack/react-query'

// A web print-only document is deliberately unavailable on an explicit browser
// offline event, even while the shared online manager is checking reachability.
export function subscribeWorksheetOnline(callback: () => void) {
  if (typeof window === 'undefined') return () => undefined
  const unsubscribe = onlineManager.subscribe(callback)
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => { unsubscribe(); window.removeEventListener('online', callback); window.removeEventListener('offline', callback) }
}
export function worksheetOnline() {
  return typeof navigator === 'undefined' || (navigator.onLine !== false && onlineManager.isOnline())
}
