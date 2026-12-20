// Снимок прогресса игр для сервера (#4404, бэкенд #4279): что уходит в
// `PUT /api/games/progress/` и в гостевой снимок перед регистрацией, и разбор ответа.
//
// На сервер уходят только факты занятия — `edition`, `status`, `bestScore`,
// `firstCompletedAt`. Состояние раунда (`round`, `view`) остаётся на устройстве:
// в нём бывают имена игроков, и сервер отклоняет запись с любым другим полем
// (`not_synced_field`). Отметки заданий маршрута (`routeTasks`) — #4280, не здесь.
//
// Модуль чистый: его читают движок синхронизации и снимок регистрации.

import {
  asGameRecord,
  parseGameOwnerProgress,
  type GameOwnerProgress,
  type GameProgressRecord,
} from '@/utils/games/gameProgressMerge'

export type GameProgressSyncRecord = Pick<GameProgressRecord, 'edition' | 'status' | 'bestScore' | 'firstCompletedAt'>

/** Тело `PUT /api/games/progress/` и поле `progress` гостевого снимка. */
export type GameProgressSnapshot = { activities: Record<string, GameProgressSyncRecord> }

/** Коды отказа записи — `REJECT_REASONS` бэкенда (`games/services/progress.py`). */
export type GameProgressRejection = { key: string; reason: string }

export type GameProgressServerState = {
  /** Прогресс аккаунта на сервере в форме стора: вливается через `mergeOwner`. */
  progress: GameOwnerProgress
  /** Ключи, которых нет в каталоге: запись остаётся на устройстве. Только в ответе `PUT`. */
  unknown: string[]
  /** Отклонённые записи с причиной: остаются на устройстве. Только в ответе `PUT`. */
  rejected: GameProgressRejection[]
}

export const toGameProgressSyncRecord = (record: GameProgressRecord): GameProgressSyncRecord => ({
  edition: record.edition,
  status: record.status,
  bestScore: record.bestScore,
  firstCompletedAt: record.firstCompletedAt,
})

/** Снимок фактов занятий; `skip` убирает записи, которые отправлять не нужно. */
export function toGameProgressSnapshot(
  activities: Record<string, GameProgressRecord>,
  skip?: (key: string, record: GameProgressSyncRecord) => boolean,
): GameProgressSnapshot {
  const snapshot: GameProgressSnapshot = { activities: {} }
  Object.keys(activities).sort().forEach((key) => {
    const record = toGameProgressSyncRecord(activities[key])
    if (!skip?.(key, record)) snapshot.activities[key] = record
  })
  return snapshot
}

/** Отпечаток фактов одной записи: меняется, только когда меняется то, что уходит на сервер. */
export const gameSyncRecordFingerprint = (record: GameProgressSyncRecord): string =>
  JSON.stringify([record.edition, record.status, record.bestScore, record.firstCompletedAt])

/** Подпись снимка: ключи уже отсортированы `toGameProgressSnapshot`. */
export const gameProgressSnapshotSignature = (snapshot: GameProgressSnapshot): string =>
  JSON.stringify(Object.entries(snapshot.activities).map(([key, record]) => [key, gameSyncRecordFingerprint(record)]))

export const isGameProgressSnapshotEmpty = (snapshot: GameProgressSnapshot): boolean =>
  Object.keys(snapshot.activities).length === 0

/**
 * Есть ли в локальном снимке факт, которого сервер не знает: запись, завершение,
 * лучший счёт или более ранняя дата первого завершения. `edition` не сравнивается:
 * сервер отвечает редакцией каталога, у занятия манифеста локальная метка другая.
 */
export function hasUnsyncedGameProgress(
  local: GameProgressSnapshot,
  server: Record<string, GameProgressRecord>,
): boolean {
  return Object.entries(local.activities).some(([key, record]) => {
    const remote = server[key]
    if (!remote) return true
    if (record.status === 'completed' && remote.status !== 'completed') return true
    if (record.bestScore !== null && (remote.bestScore === null || record.bestScore > remote.bestScore)) return true
    return record.firstCompletedAt !== null
      && (remote.firstCompletedAt === null || record.firstCompletedAt < remote.firstCompletedAt)
  })
}

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

/** Разбор ответа `GET`/`PUT /api/games/progress/`; чужие формы дают пустой прогресс. */
export function parseGameProgressServerState(dto: unknown): GameProgressServerState {
  const raw = asGameRecord(dto)
  const rejected: GameProgressRejection[] = []
  if (Array.isArray(raw?.rejected)) {
    raw.rejected.forEach((item) => {
      const entry = asGameRecord(item)
      if (entry && typeof entry.key === 'string' && typeof entry.reason === 'string') {
        rejected.push({ key: entry.key, reason: entry.reason })
      }
    })
  }
  return {
    // Записи сервера идут через тот же разбор, что и persist: неизвестное отбрасывается.
    progress: { activities: parseGameOwnerProgress({ activities: raw?.activities }).activities, routeTasks: {} },
    unknown: asStringList(raw?.unknown),
    rejected,
  }
}
