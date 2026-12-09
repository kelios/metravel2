export type RouteTaskStatus = 'done' | 'skipped'

const storageKey = (travelId: number, taskId: string) =>
  `metravel:route-tasks:v1:${travelId}:${encodeURIComponent(taskId)}`

export function readRouteTaskStatus(travelId: number, taskId: string): RouteTaskStatus | undefined {
  try {
    const value = typeof window !== 'undefined' ? window.localStorage.getItem(storageKey(travelId, taskId)) : null
    return value === 'done' || value === 'skipped' ? value : undefined
  } catch {
    return undefined
  }
}

export function writeRouteTaskStatus(travelId: number, taskId: string, value: RouteTaskStatus): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(storageKey(travelId, taskId), value)
  } catch {
    // The local UI still works when browser storage is unavailable.
  }
}
