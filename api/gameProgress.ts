// Прогресс игр аккаунта на сервере (#4404, бэкенд #4279). Контракт —
// `openspec/changes/add-game-progress-sync-4279/design.md` бэкенд-репозитория.
//
// `GET`/`PUT /api/games/progress/` — только для вошедших: авторизация через общий
// `apiClient` (на web — HttpOnly cookie и CSRF, в приложениях — `Authorization: Token`).
// `POST /api/games/progress/guest-handoff/` — анонимный снимок гостя перед регистрацией.

import { apiClient } from '@/api/client'
import {
  parseGameProgressServerState,
  type GameProgressServerState,
  type GameProgressSnapshot,
} from '@/utils/games/gameProgressSnapshot'

const GAME_PROGRESS_ENDPOINT = '/games/progress/'
/** Синхронизация фоновая: молчащий сервер не должен держать запрос долго. */
const GAME_PROGRESS_TIMEOUT_MS = 10000
/** Снимок стоит перед отправкой формы регистрации и не должен её тормозить. */
const GAME_GUEST_HANDOFF_TIMEOUT_MS = 5000

export async function fetchGameProgress(): Promise<GameProgressServerState> {
  const dto = await apiClient.get<unknown>(GAME_PROGRESS_ENDPOINT, GAME_PROGRESS_TIMEOUT_MS)
  return parseGameProgressServerState(dto)
}

/**
 * Сервер сливает снимок объединением, как `mergeGameProgress`, и отвечает итоговым
 * прогрессом аккаунта, ключами вне каталога (`unknown`) и отклонёнными записями
 * (`rejected: [{key, reason}]`). 400 — только сломанная форма тела.
 */
export async function putGameProgress(snapshot: GameProgressSnapshot): Promise<GameProgressServerState> {
  const dto = await apiClient.put<unknown>(GAME_PROGRESS_ENDPOINT, snapshot, GAME_PROGRESS_TIMEOUT_MS)
  return parseGameProgressServerState(dto)
}

export type GameGuestHandoffPayload = {
  /** Ключ сессии устройства — тот же, что у снимков квеста и адвента. */
  session_key: string
  progress: GameProgressSnapshot
}

/**
 * `POST /api/games/progress/guest-handoff/` — ответ 204. 400, если в снимке нет ни
 * одной принятой записи известного занятия. `skipAuth`: шлёт гость, как у адвента.
 */
export async function sendGameGuestHandoff(payload: GameGuestHandoffPayload): Promise<void> {
  await apiClient.request<null>(
    `${GAME_PROGRESS_ENDPOINT}guest-handoff/`,
    { method: 'POST', body: JSON.stringify(payload), skipAuth: true },
    GAME_GUEST_HANDOFF_TIMEOUT_MS,
  )
}
