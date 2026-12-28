/**
 * scripts/lib/questProtocol.js
 * Протокол публичного чтения квеста для скриптов — пара к `api/questProtocol.ts`.
 * После переключения #4318 сервер отвечает 426 на `by-quest-id` без этого
 * заголовка. Заголовок ключей ответа не открывает: их отдаёт только
 * `lib/questEditorBundles.js` (#5265).
 */
const QUEST_PROTOCOL_HEADERS = Object.freeze({ 'X-MeTravel-Quest-Protocol': '2' })

module.exports = { QUEST_PROTOCOL_HEADERS }
