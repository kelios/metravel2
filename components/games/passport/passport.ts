import { asGameRecord, routeTaskProgressKey, type GameOwnerProgress } from '@/utils/games/gameProgressMerge'
import type { GameActivity } from '../gameActivity'

export type Stamp = { key: string; label: string; day: string }
export type PassportEntry = { places: Omit<Stamp, 'day'>[]; stops: string[] }

export function passportEntry(activity: Pick<GameActivity, 'bindings' | 'title' | 'payload' | 'kind'>): PassportEntry {
  const places = (activity.bindings ?? []).flatMap(({ targetType, targetId, label }) =>
    (targetType === 'travel' || targetType === 'place') && targetId
      ? [{ key: targetType + ':' + targetId, label: label || activity.title }]
      : [])
  const { placeTitle, travelId, tasks } = activity.payload ?? {}
  // У листа раскраски есть короткое название самого места. Привязка travel
  // часто подписана полным заголовком маршрута сразу по нескольким городам.
  if (activity.kind === 'coloring' && places.length === 1 && typeof placeTitle === 'string' && placeTitle.trim()) {
    places[0].label = placeTitle.trim()
  }
  const stops = activity.kind === 'route-tasks' && typeof travelId === 'number' && Array.isArray(tasks)
    ? tasks.flatMap(task => {
      const id = asGameRecord(task)?.id
      return typeof id === 'string' ? [routeTaskProgressKey(travelId, id)] : []
    }) : []
  return { places, stops: [...new Set(stops)] }
}

export function routeStampReady(stops: string[], marks: GameOwnerProgress['routeTasks']): boolean {
  return stops.length > 0 && stops.filter(key => marks[key] === 'done').length * 2 >= stops.length
}

// Один ключ прогресса на занятие во всех редакциях. Лимит сервера (#4280)
// относится к дате первого завершения в UTC, даже при синхронизации через несколько дней.
export function buildPassport(progress: GameOwnerProgress, entries: Map<string, PassportEntry>, now = Date.now()) {
  const completions = Object.entries(progress.activities).flatMap(([key, record]) => {
    // Printable worksheets are excluded from all three badge criteria by GamePassport (#4294).
    if (key.startsWith('worksheet:')) return []
    const time = Date.parse(record.firstCompletedAt ?? '')
    return record.status === 'completed' && time <= now ? [{ key, time }] : []
  }).sort((a, b) => a.time - b.time || a.key.localeCompare(b.key))

  const seen = new Set<string>()
  const formats = new Set<string>()
  const stamps: Stamp[] = []
  let previousDay = ''
  let count = 0
  for (const { key, time } of completions) {
    const kind = key.split(':')[0]
    formats.add(kind)
    const entry = entries.get(key)
    if (!entry || (kind === 'route-tasks' && !routeStampReady(entry.stops, progress.routeTasks))) continue
    const day = new Date(time).toISOString().slice(0, 10)
    if (day !== previousDay) {
      previousDay = day
      count = 0
    }
    for (const place of [...entry.places].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)) {
      if (count === 3) break
      if (seen.has(place.key)) continue
      seen.add(place.key)
      stamps.push({ ...place, day })
      count++
    }
  }
  return { stamps, activities: completions.length, formats: formats.size }
}
