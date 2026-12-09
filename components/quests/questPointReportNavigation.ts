import { normalizeInternalAuthRedirect } from '@/utils/authNavigation'

const PARAM = 'reportPoint'
const STORAGE_PREFIX = 'quest:report-return:'
const RETURN_TTL = 30 * 60 * 1000

const parsePoint = (value: string | null): number | undefined => {
  if (!value || !/^[1-9]\d*$/.test(value)) return undefined
  const point = Number(value)
  return Number.isSafeInteger(point) ? point : undefined
}

export function buildQuestPointReportRedirect(path: string, point: number): string {
  const url = new URL(normalizeInternalAuthRedirect(path), 'https://metravel.by')
  url.searchParams.set(PARAM, String(point))
  return url.pathname + url.search + url.hash
}

/** Preserve the active card when the browser Back button cancels login. */
export function rememberQuestPointReport(location: Location, storage: Storage, point: number): void {
  storage.setItem(STORAGE_PREFIX + location.pathname, JSON.stringify({ point, until: Date.now() + RETURN_TTL }))
}

/** A query is for successful login. Session storage is just a one-time Back fallback. */
export function takeQuestPointReport(window: Window, authenticated: boolean): number | undefined {
  const url = new URL(window.location.href)
  const key = STORAGE_PREFIX + url.pathname
  let remembered: number | undefined
  try {
    const raw = window.sessionStorage.getItem(key)
    window.sessionStorage.removeItem(key)
    if (raw) {
      const item = JSON.parse(raw)
      if (item?.until > Date.now()) remembered = parsePoint(String(item.point))
    }
  } catch {
    // Navigation still works when storage is denied.
  }
  const point = parsePoint(url.searchParams.get(PARAM))
  if (authenticated && url.searchParams.has(PARAM)) {
    url.searchParams.delete(PARAM)
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }
  return (authenticated ? point : undefined) ?? remembered
}
