import { Platform } from 'react-native'

export const MAP_RADIUS_PRELOAD_GLOBAL = '__metravelMapRadiusPreload'
export const MAP_RADIUS_PRELOAD_TTL_MS = 15_000

type MapRadiusPreloadEntry = {
  url: string
  startedAt: number
  response: Promise<Response>
  controller: AbortController
  deadline: number
}

const createAbortError = () => new DOMException('Aborted', 'AbortError')
/** Радиус, под который сделан preload: из `where` в его URL. */
const readPreloadRadius = (url: string): string | null => {
  try {
    const where = new URL(url).searchParams.get('where')
    const radius = where ? (JSON.parse(where) as { radius?: unknown }).radius : undefined
    return typeof radius === 'number' || typeof radius === 'string' ? String(radius) : null
  } catch {
    return null
  }
}

// #3856: экран карты сам нормализует адрес в `/map?radius=<радиус>` (useMapUrlAnchors) через
// ~0,7 с после старта. Если ответ preload медленнее, чистая проверка `!search` после ожидания
// отвергала собственную запись приложения, preload обрывался и тот же запрос уходил второй раз.
// Запись радиуса, равного радиусу preload, запрос не меняет; любой другой адрес по-прежнему
// считается сменой маршрута.
const isEligibleDocument = (preloadRadius: string | null) => {
  if (!/^\/map\/?$/.test(window.location.pathname) || window.localStorage.getItem('userId') !== null) return false
  const { search } = window.location
  if (!search) return true
  const params = new URLSearchParams(search)
  return preloadRadius !== null && [...params.keys()].length === 1 && params.get('radius') === preloadRadius
}

/** One document, one matching query. The normal request owns all cache and retry policy. */
export async function consumeMapRadiusPreload<Result>(
  url: string,
  signal: AbortSignal | undefined,
  readResponse: (response: Response) => Promise<Result>,
): Promise<Result | undefined> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined
  const scope = window as typeof window & { [MAP_RADIUS_PRELOAD_GLOBAL]?: MapRadiusPreloadEntry }
  const entry = scope[MAP_RADIUS_PRELOAD_GLOBAL]
  if (!entry) return undefined

  delete scope[MAP_RADIUS_PRELOAD_GLOBAL]
  const abort = () => entry.controller.abort()
  const preloadRadius = readPreloadRadius(entry.url)
  try {
    if (signal?.aborted) throw createAbortError()
    if (entry.url !== url || entry.controller.signal.aborted ||
        Date.now() - entry.startedAt >= MAP_RADIUS_PRELOAD_TTL_MS || !isEligibleDocument(preloadRadius)) return undefined

    signal?.addEventListener('abort', abort, { once: true })
    const response = await entry.response
    if (signal?.aborted) throw createAbortError()
    if (!response.ok || response.bodyUsed || entry.controller.signal.aborted || !isEligibleDocument(preloadRadius)) return undefined
    const result = await readResponse(response)
    if (signal?.aborted) throw createAbortError()
    return entry.controller.signal.aborted || !isEligibleDocument(preloadRadius) ? undefined : result
  } catch {
    if (signal?.aborted) throw createAbortError()
    return undefined
  } finally {
    clearTimeout(entry.deadline)
    signal?.removeEventListener('abort', abort)
    abort()
  }
}
