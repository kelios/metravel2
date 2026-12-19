// Одноразовый перенос прогресса игр из старых ключей браузера в стор (#4274).
//
// До #4274 отметки заданий маршрута жили в `localStorage`
// (`metravel:route-tasks:v1:<статья>:<задание>`, #3677), а раунд викторины и
// колоды — в `sessionStorage` вкладки (`metravel:games:v1:<вид>:<id>`, #3630).
// После выката они не должны молча пропасть: при первом чтении стора всё
// найденное уходит гостю (`mergeOwner('guest', …)`), а после входа — в аккаунт
// обычным `adoptGuest`. Перенесённые ключи удаляются, повторного переноса нет.
// Только web: в приложениях этих хранилищ не было.

import {
  asGameRecord,
  compactGameRecord,
  emptyGameOwnerProgress,
  mergeGameProgressRecord,
  type GameOwnerProgress,
  type GameProgressRecord,
} from '@/utils/games/gameProgressMerge'

const ROUTE_TASK_PREFIX = 'metravel:route-tasks:v1:'
const GAME_SESSION_KEY = /^metravel:games:v1:(quiz|deck-round|deck-view):(.+)$/
const ROUTE_TASK_KEY = /^metravel:route-tasks:v1:(\d+):(.+)$/

type LegacyStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'>

function storageEntries(storage: LegacyStorage | null, matches: (key: string) => boolean): [string, string][] {
  if (!storage) return []
  const entries: [string, string][] = []
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      const value = key && matches(key) ? storage.getItem(key) : null
      if (key && value !== null) entries.push([key, value])
    }
  } catch {
    return entries
  }
  return entries
}

/** Чистый разбор старых записей; неизвестное и битое пропускается. */
export function parseLegacyGameProgress(local: [string, string][], session: [string, string][]): GameOwnerProgress {
  const progress = emptyGameOwnerProgress()

  local.forEach(([key, value]) => {
    const match = ROUTE_TASK_KEY.exec(key)
    // Суффикс ключа уже закодирован `encodeURIComponent` — как и ключ стора.
    if (match && (value === 'done' || value === 'skipped')) progress.routeTasks[`${match[1]}:${match[2]}`] = value
  })

  session.forEach(([key, raw]) => {
    const match = GAME_SESSION_KEY.exec(key)
    if (!match) return
    let entry: Record<string, unknown> | null = null
    try {
      entry = asGameRecord(JSON.parse(raw))
    } catch {
      return
    }
    if (!entry || typeof entry.edition !== 'string' || entry.value === undefined) return
    const [, scope, id] = match
    const progressKey = `${scope === 'quiz' ? 'quiz' : 'deck'}:${id}`
    const view = entry.value === 'round' || entry.value === 'description' ? entry.value : undefined
    if (scope === 'deck-view' && !view) return
    const record: GameProgressRecord = compactGameRecord({
      edition: entry.edition,
      status: 'started',
      bestScore: null,
      firstCompletedAt: null,
      ...(scope === 'deck-view' ? { view } : { round: entry.value }),
    })
    const existing = progress.activities[progressKey]
    // Раунд колоды и место в ней лежали в двух ключах одной редакции.
    progress.activities[progressKey] = !existing
      ? record
      : existing.edition === record.edition
        ? compactGameRecord({ ...existing, round: existing.round ?? record.round, view: existing.view ?? record.view })
        : mergeGameProgressRecord(existing, record)
  })

  return progress
}

function browserStorage(name: 'localStorage' | 'sessionStorage'): LegacyStorage | null {
  try {
    return typeof window === 'undefined' ? null : window[name]
  } catch {
    return null
  }
}

/**
 * Забирает старые записи из хранилищ браузера: разбирает и удаляет ключи.
 * Возвращает `null`, когда переносить нечего.
 */
export function takeLegacyGameProgress(
  local: LegacyStorage | null = browserStorage('localStorage'),
  session: LegacyStorage | null = browserStorage('sessionStorage'),
): GameOwnerProgress | null {
  const localEntries = storageEntries(local, key => key.startsWith(ROUTE_TASK_PREFIX))
  const sessionEntries = storageEntries(session, key => GAME_SESSION_KEY.test(key))
  if (localEntries.length === 0 && sessionEntries.length === 0) return null
  const progress = parseLegacyGameProgress(localEntries, sessionEntries)
  try {
    localEntries.forEach(([key]) => local?.removeItem(key))
    sessionEntries.forEach(([key]) => session?.removeItem(key))
  } catch {
    // Ключ останется; повторный перенос сольётся без дублей.
  }
  return progress
}
