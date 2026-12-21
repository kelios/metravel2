// Обмен прогрессом игр с сервером (#4404, бэкенд #4279): синхронизация аккаунта
// и гостевой снимок перед регистрацией. Единственная точка, где прогресс игр
// уходит в сеть.
//
// Размещение в бандле. Модуль статически импортирует `useGameProgressOwner`, то
// есть он лежит в уже ленивых игровых чанках рядом со `gameProgressStore`
// (экраны `/games`, встройки `gamesEmbedModules`) и своей ленивой границы не
// создаёт. Форма регистрации берёт его одним `import()` (`gameGuestHandoff.ts`):
// граница одна, и стор, снимок и api не расходятся по отдельным файлам.
//
// Синхронизация аккаунта. Движок один на владельца `u<id>` и живёт, пока страница
// открыта; включает его `useGameProgressOwner` только для аккаунта — гость
// запросов не делает.
// - Первый захват владельца — `GET /api/games/progress/`: на новом устройстве
//   прогресс аккаунта приходит с сервера и вливается через `mergeOwner`.
// - Дальше — `PUT` со снимком фактов (`toGameProgressSnapshot`), когда в нём есть
//   то, чего сервер не знает: начало занятия, завершение, лучший счёт, перенесённый
//   гостевой прогресс. Ход раунда меняет только `round` — запроса нет. Запись
//   с дебаунсом; ответ (итог аккаунта) вливается через `mergeOwner`.
// - Ключи из `unknown` и `rejected` остаются на устройстве и не уходят снова, пока
//   их запись не изменится. Тот же снимок, на который сервер уже ответил, не
//   повторяется.
// - Сбой сети, 5xx, 429 — тихий повтор позже с растущей паузой; игра не ждёт.
//   401/403 — сессии нет, движок молчит до следующего захвата.
// - Перед каждым запросом владелец сверяется с текущей сессией: после выхода или
//   смены аккаунта снимок прежнего владельца под чужой cookie не уходит.

import { ApiError } from '@/api/clientErrors'
import { fetchGameProgress, putGameProgress, sendGameGuestHandoff } from '@/api/gameProgress'
import { useAuthStore } from '@/stores/authStore'
import { buildGameOwnerKey, GAME_GUEST_OWNER, useGameProgressStore } from '@/stores/gameProgressStore'
import type { GameOwnerProgress, RouteTaskStatus } from '@/utils/games/gameProgressMerge'
import {
  gameProgressSnapshotSignature,
  gameSyncRecordFingerprint,
  hasUnsyncedGameProgress,
  isGameProgressSnapshotEmpty,
  isUnsyncedRouteTask,
  toGameProgressSnapshot,
  type GameProgressServerState,
  type GameProgressSnapshot,
} from '@/utils/games/gameProgressSnapshot'

/** Пауза после изменения: начало и завершение подряд уходят одним запросом. */
export const GAME_PROGRESS_SYNC_DEBOUNCE_MS = 2000
export const GAME_PROGRESS_SYNC_RETRY_BASE_MS = 30_000
export const GAME_PROGRESS_SYNC_RETRY_MAX_MS = 10 * 60_000

type OwnerSync = {
  owner: string
  refs: number
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
  /** Локальное изменилось во время запроса — после него нужен ещё один проход. */
  rerun: boolean
  /** Сессия отвергла запрос (401/403): молчим до следующего захвата. */
  halted: boolean
  failures: number
  /** Прогресс аккаунта по последнему ответу сервера; `null` — сервер ещё не прочитан. */
  server: GameOwnerProgress | null
  /** Подпись снимка, на который сервер уже ответил (или отверг форму), — не повторяется. */
  settled: string | null
  /** Ключ → отпечаток записи, которую сервер не принял (`unknown`, `rejected`). */
  parked: Map<string, string>
  parkedMarks: Map<string, RouteTaskStatus>
  /** Подпись локальных фактов, по которой подписка отличает ход раунда от факта. */
  seen: string
  unsubscribe: (() => void) | null
}

const syncs = new Map<string, OwnerSync>()

const currentOwner = (): string | null => buildGameOwnerKey(useAuthStore.getState())

const localSnapshot = (sync: OwnerSync): GameProgressSnapshot =>
  toGameProgressSnapshot(
    useGameProgressStore.getState().byOwner[sync.owner]?.activities ?? {},
    (key, record) => sync.parked.get(key) === gameSyncRecordFingerprint(record),
    useGameProgressStore.getState().byOwner[sync.owner]?.routeTasks,
    (key, mark) => sync.parkedMarks.get(key) === mark,
  )

/** Снимок к отправке или `null`, если серверу сообщать нечего. */
function pendingSnapshot(sync: OwnerSync): { snapshot: GameProgressSnapshot; signature: string } | null {
  const snapshot = localSnapshot(sync)
  if (isGameProgressSnapshotEmpty(snapshot) || !hasUnsyncedGameProgress(snapshot, sync.server?.activities ?? {}, sync.server?.routeTasks)) return null
  // #4280 accepts at most 500 marks per request. Send only unsynced marks in batches.
  const marks = Object.entries(snapshot.routeTasks ?? {})
    .filter(([key, mark]) => isUnsyncedRouteTask(mark, sync.server?.routeTasks[key])).slice(0, 500)
  if (marks.length) snapshot.routeTasks = Object.fromEntries(marks)
  else delete snapshot.routeTasks
  const signature = gameProgressSnapshotSignature(snapshot)
  return signature === sync.settled ? null : { snapshot, signature }
}

function absorb(sync: OwnerSync, state: GameProgressServerState): void {
  sync.server = state.progress
  useGameProgressStore.getState().mergeOwner(sync.owner, state.progress)
}

function park(sync: OwnerSync, snapshot: GameProgressSnapshot, state: GameProgressServerState): void {
  const refused = [...state.unknown, ...state.rejected.map((item) => item.key)]
  refused.forEach((key) => {
    const record = snapshot.activities[key]
    if (record) sync.parked.set(key, gameSyncRecordFingerprint(record))
  })
  const refusedMarks = [...(state.unknownRouteTasks ?? []), ...(state.rejectedRouteTasks ?? []).map(item => item.key)]
  refusedMarks.forEach(key => {
    const mark = snapshot.routeTasks?.[key]
    if (mark) sync.parkedMarks.set(key, mark)
  })
}

function schedule(sync: OwnerSync, delay: number): void {
  if (sync.halted) return
  if (sync.timer) clearTimeout(sync.timer)
  sync.timer = setTimeout(() => {
    sync.timer = null
    void run(sync)
  }, delay)
}

const retryDelay = (failures: number): number =>
  Math.min(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 2 ** Math.max(0, failures - 1), GAME_PROGRESS_SYNC_RETRY_MAX_MS)

async function run(sync: OwnerSync): Promise<void> {
  if (sync.halted) return
  if (sync.inFlight) {
    sync.rerun = true
    return
  }
  sync.inFlight = true
  let attempted: string | null = null
  try {
    if (currentOwner() !== sync.owner) return
    if (!sync.server) absorb(sync, await fetchGameProgress())
    if (currentOwner() !== sync.owner) return
    // A user may tap «skip» after a completed stop has already been saved to the
    // account. The server's stronger fact needs no PUT, but must win locally too.
    const localMarks = useGameProgressStore.getState().byOwner[sync.owner]?.routeTasks ?? {}
    const strongerMarks: Record<string, RouteTaskStatus> = {}
    Object.entries(localMarks).forEach(([key, mark]) => {
      if (mark === 'skipped' && sync.server?.routeTasks[key] === 'done') strongerMarks[key] = 'done'
    })
    if (Object.keys(strongerMarks).length) {
      useGameProgressStore.getState().mergeOwner(sync.owner, { activities: {}, routeTasks: strongerMarks })
    }
    const pending = pendingSnapshot(sync)
    if (pending) {
      attempted = pending.signature
      const state = await putGameProgress(pending.snapshot)
      park(sync, pending.snapshot, state)
      sync.settled = pending.signature
      absorb(sync, state)
      if (pendingSnapshot(sync)) sync.rerun = true
    }
    sync.failures = 0
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 0
    if (status === 401 || status === 403) {
      sync.halted = true
    } else if (status === 400 && attempted) {
      // Сервер отверг форму тела: тот же снимок не повторяем, следующий факт — новый снимок.
      sync.settled = attempted
    } else {
      sync.failures += 1
      // Повтор — пока открыт игровой экран; иначе при следующем захвате.
      if (sync.refs > 0) schedule(sync, retryDelay(sync.failures))
    }
  } finally {
    sync.inFlight = false
    if (sync.rerun) {
      sync.rerun = false
      schedule(sync, GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    }
  }
}

function subscribe(sync: OwnerSync): () => void {
  sync.seen = gameProgressSnapshotSignature(localSnapshot(sync))
  return useGameProgressStore.subscribe((state, previous) => {
    if (state.byOwner[sync.owner] === previous.byOwner[sync.owner]) return
    const seen = gameProgressSnapshotSignature(localSnapshot(sync))
    if (seen === sync.seen) return
    sync.seen = seen
    schedule(sync, GAME_PROGRESS_SYNC_DEBOUNCE_MS)
  })
}

/**
 * Включает синхронизацию владельца, пока захват не отпущен; захватов может быть
 * несколько (хаб, раунд, задания маршрута). Гость — без запросов.
 */
export function acquireGameProgressSync(owner: string): () => void {
  if (!owner || owner === GAME_GUEST_OWNER) return () => undefined
  let sync = syncs.get(owner)
  if (!sync) {
    sync = {
      owner, refs: 0, timer: null, inFlight: false, rerun: false, halted: false, failures: 0,
      server: null, settled: null, parked: new Map(), parkedMarks: new Map(), seen: '', unsubscribe: null,
    }
    syncs.set(owner, sync)
  }
  const active = sync
  active.refs += 1
  if (active.refs === 1) {
    active.halted = false
    active.unsubscribe = subscribe(active)
    // Вход или возврат на игровой экран: прочитать сервер (один раз) и отправить новое.
    schedule(active, 0)
  }
  let released = false
  return () => {
    if (released) return
    released = true
    active.refs -= 1
    if (active.refs > 0) return
    active.unsubscribe?.()
    active.unsubscribe = null
    // Запись в дебаунсе ещё уйдёт: факт, сделанный перед уходом с экрана, не теряется.
  }
}

/**
 * Снимок фактов гостя для переноса при регистрации или `null`, когда переносить
 * нечего. На native persist читается из AsyncStorage асинхронно — без гидрации
 * гость выглядит пустым.
 */
export async function readGuestGameProgressSnapshot(): Promise<GameProgressSnapshot | null> {
  const { persist } = useGameProgressStore
  if (!persist.hasHydrated()) await persist.rehydrate()
  const guest = useGameProgressStore.getState().byOwner[GAME_GUEST_OWNER]
  if (!guest) return null
  const snapshot = toGameProgressSnapshot(guest.activities)
  return isGameProgressSnapshotEmpty(snapshot) ? null : snapshot
}

/**
 * `POST /api/games/progress/guest-handoff/`: снимок гостя под ключом сессии
 * устройства. Завершается после ответа 204; отказ (400 — ни одного известного
 * занятия) и сбой сети уходят исключением.
 */
export async function storeGuestGameProgressSnapshot(sessionKey: string, progress: GameProgressSnapshot): Promise<void> {
  await sendGameGuestHandoff({ session_key: sessionKey, progress })
}
