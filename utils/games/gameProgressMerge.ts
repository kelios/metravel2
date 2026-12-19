// Прогресс игр на устройстве (#4274): типы записи и слияние «объединением, не
// выбором победителя», как `utils/advent/adventProgressMerge.ts`. Факт
// завершения остаётся везде, где он случился: самая ранняя дата первого
// завершения и лучший счёт. Незавершённый раунд не сливается по частям —
// берётся целиком у той стороны, где он есть (сначала у цели).

export type GameProgressStatus = 'started' | 'completed'
/** Где игрок оставил колоду: в раунде или на описании («Продолжить игру» на хабе). */
export type GameDeckView = 'round' | 'description'
export type RouteTaskStatus = 'done' | 'skipped'

export type GameProgressRecord = {
  /** Метка редакции содержания (`gameEditionKey`), к которой относятся `round` и `view`. */
  edition: string
  status: GameProgressStatus
  bestScore: number | null
  /** ISO-время первого завершения на этом устройстве. */
  firstCompletedAt: string | null
  /** Состояние незавершённого раунда; формат знает экран игры и сам его проверяет. */
  round?: unknown
  view?: GameDeckView
}

export type GameOwnerProgress = {
  /** Ключ — `gameProgressKey` занятия (`<kind>:<id первого выпуска или slug>`). */
  activities: Record<string, GameProgressRecord>
  /** Ключ — `routeTaskProgressKey(travelId, taskId)`. */
  routeTasks: Record<string, RouteTaskStatus>
}

export function asGameRecord(value: unknown): Record<string, unknown> | null {
  return !!value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

export const emptyGameOwnerProgress = (): GameOwnerProgress => ({ activities: {}, routeTasks: {} })

export const routeTaskProgressKey = (travelId: number, taskId: string): string =>
  `${travelId}:${encodeURIComponent(taskId)}`

const earliest = (a: string | null, b: string | null): string | null => {
  if (!a) return b
  if (!b) return a
  return a <= b ? a : b
}

const best = (a: number | null, b: number | null): number | null => {
  if (a === null) return b
  if (b === null) return a
  return Math.max(a, b)
}

const hasLiveRound = (record: GameProgressRecord) => record.round !== undefined || record.view !== undefined

/** Запись без пустых полей раунда: `undefined` не попадает в persist и в сравнения. */
export function compactGameRecord(record: GameProgressRecord): GameProgressRecord {
  const { round, view, ...facts } = record
  return { ...facts, ...(round !== undefined ? { round } : {}), ...(view !== undefined ? { view } : {}) }
}

export function mergeGameProgressRecord(target: GameProgressRecord, source: GameProgressRecord): GameProgressRecord {
  const live = hasLiveRound(target) || !hasLiveRound(source) ? target : source
  return compactGameRecord({
    edition: live.edition,
    status: target.status === 'completed' || source.status === 'completed' ? 'completed' : 'started',
    bestScore: best(target.bestScore, source.bestScore),
    firstCompletedAt: earliest(target.firstCompletedAt, source.firstCompletedAt),
    round: live.round,
    view: live.view,
  })
}

/** Отметка «выполнено» сильнее «пропущено»: выполненное задание — факт. */
const mergeRouteTask = (target: RouteTaskStatus | undefined, source: RouteTaskStatus): RouteTaskStatus =>
  target === 'done' || source === 'done' ? 'done' : target ?? source

export function mergeGameProgress(target: GameOwnerProgress, source: GameOwnerProgress): GameOwnerProgress {
  const activities = { ...target.activities }
  Object.entries(source.activities).forEach(([key, record]) => {
    activities[key] = activities[key] ? mergeGameProgressRecord(activities[key], record) : compactGameRecord(record)
  })
  const routeTasks = { ...target.routeTasks }
  Object.entries(source.routeTasks).forEach(([key, status]) => {
    routeTasks[key] = mergeRouteTask(routeTasks[key], status)
  })
  return { activities, routeTasks }
}

export const isGameProgressEmpty = (progress: GameOwnerProgress): boolean =>
  Object.keys(progress.activities).length === 0 && Object.keys(progress.routeTasks).length === 0

/**
 * Запись, приведённая к редакции: при смене редакции незавершённый раунд и место
 * в колоде сбрасываются, факт завершения (`status`, `bestScore`,
 * `firstCompletedAt`) остаётся.
 */
export function gameRecordForEdition(record: GameProgressRecord | undefined, edition: string): GameProgressRecord {
  if (!record) return { edition, status: 'started', bestScore: null, firstCompletedAt: null }
  if (record.edition === edition) return record
  return { edition, status: record.status, bestScore: record.bestScore, firstCompletedAt: record.firstCompletedAt }
}

const STATUSES: readonly unknown[] = ['started', 'completed']
const VIEWS: readonly unknown[] = ['round', 'description']
const ROUTE_TASK_STATUSES: readonly unknown[] = ['done', 'skipped']

/** Разбор сохранённой записи: хранилище изменяемо, неизвестное отбрасывается. */
export function parseGameProgressRecord(value: unknown): GameProgressRecord | null {
  const raw = asGameRecord(value)
  if (!raw || typeof raw.edition !== 'string' || !STATUSES.includes(raw.status)) return null
  const bestScore = typeof raw.bestScore === 'number' && Number.isFinite(raw.bestScore) ? raw.bestScore : null
  const firstCompletedAt = typeof raw.firstCompletedAt === 'string' && raw.firstCompletedAt ? raw.firstCompletedAt : null
  return compactGameRecord({
    edition: raw.edition,
    status: raw.status as GameProgressStatus,
    bestScore,
    firstCompletedAt,
    round: raw.round ?? undefined,
    view: VIEWS.includes(raw.view) ? raw.view as GameDeckView : undefined,
  })
}

export function parseGameOwnerProgress(value: unknown): GameOwnerProgress {
  const raw = asGameRecord(value)
  const progress = emptyGameOwnerProgress()
  Object.entries(asGameRecord(raw?.activities) ?? {}).forEach(([key, record]) => {
    const parsed = parseGameProgressRecord(record)
    if (parsed) progress.activities[key] = parsed
  })
  Object.entries(asGameRecord(raw?.routeTasks) ?? {}).forEach(([key, status]) => {
    if (ROUTE_TASK_STATUSES.includes(status)) progress.routeTasks[key] = status as RouteTaskStatus
  })
  return progress
}
