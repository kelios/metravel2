// Серверный перенос гостевого прогресса игр при регистрации по письму (#4404,
// бэкенд #4279).
//
// Механизм — как у адвента (`utils/advent/adventGuestHandoff.ts`): гостевой
// прогресс живёт в хранилище этого браузера (`gameProgressStore`, ключ `guest`),
// а ссылку из письма подтверждения часто открывает другой браузер, где локальной
// копии нет. Поэтому перед отправкой формы снимок фактов уходит на сервер под
// ключом сессии устройства (тот же ключ, что у снимков квеста и адвента),
// регистрация несёт его в `games_handoff_session_key`, подтверждение сливает
// снимок в аккаунт.
//
// Порядок обязателен: снимок должен ЗАВЕРШИТЬСЯ до `POST` регистрации — иначе
// сервер не найдёт его по ключу и перенос молча не случится. Поэтому ключ
// возвращается только после ответа 204.
//
// Деградация: 400 (в снимке нет известных занятий), сеть, таймаут — регистрация
// идёт без ключа, локальная копия остаётся для `adoptGuest` в этом же браузере.
//
// Модуль лёгкий: стор, api и ключ сессии подтягиваются лениво.

/**
 * Отправляет гостевой прогресс игр, если он есть. Возвращает `session_key` для
 * поля регистрации `games_handoff_session_key` или `null`, когда переносить
 * нечего или снимок не принят.
 */
export async function prepareGameGuestHandoff(): Promise<string | null> {
  try {
    const { GAME_GUEST_OWNER, useGameProgressStore } = await Promise.resolve(import('@/stores/gameProgressStore'))
    // Native читает persist из AsyncStorage асинхронно — без гидрации гость «пустой».
    if (!useGameProgressStore.persist.hasHydrated()) await useGameProgressStore.persist.rehydrate()
    const guest = useGameProgressStore.getState().byOwner[GAME_GUEST_OWNER]
    if (!guest) return null
    const { isGameProgressSnapshotEmpty, toGameProgressSnapshot } =
      await Promise.resolve(import('@/utils/games/gameProgressSnapshot'))
    const progress = toGameProgressSnapshot(guest.activities)
    if (isGameProgressSnapshotEmpty(progress)) return null

    const { getQuestAttemptSessionKey } = await Promise.resolve(import('@/utils/questAnswerTelemetry'))
    const { sendGameGuestHandoff } = await Promise.resolve(import('@/api/gameProgress'))
    const sessionKey = await getQuestAttemptSessionKey()
    await sendGameGuestHandoff({ session_key: sessionKey, progress })
    return sessionKey
  } catch (error) {
    // Снимок — страховка, а не условие регистрации.
    const { devWarn } = require('@/utils/logger')
    devWarn('Game guest progress handoff was not stored:', error)
    return null
  }
}
