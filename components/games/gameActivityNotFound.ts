/**
 * #4272: loader страницы занятия ответил «такого занятия нет». Рендерер на маршрут без
 * loader'а отвечает 200 с телом `null`, поэтому `null` значит «у сервера данных нет», а не
 * «не найдено» (`docs/features/games.md`). Модуль без импортов: экран проверяет маркер, не
 * втягивая серверный loader в свой чанк (образец — `questRouteNotFound.ts`).
 */
export type GameActivityNotFound = { kind: 'not_found'; slug: string }

export function isGameActivityNotFound(data: unknown): data is GameActivityNotFound {
  return !!data && typeof data === 'object' && (data as { kind?: unknown }).kind === 'not_found'
}

/**
 * Маркер «не найдено» для сегмента адреса, который занятием быть не может (#4391): регистр,
 * чужие символы, зарезервированное слово. Один вид у loader'а и у маршрута: сырой сегмент
 * в разметку не попадает, только в маркер, и обрезается до длины `slug`.
 */
export function gameActivityNotFoundMarker(segment: unknown): GameActivityNotFound {
  const raw = Array.isArray(segment) ? segment[0] : segment
  return { kind: 'not_found', slug: typeof raw === 'string' ? raw.slice(0, 100) : '' }
}
