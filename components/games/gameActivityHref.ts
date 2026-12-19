import { gameSessionId, type GameActivity } from './gameActivity'

/**
 * Адрес занятия — единственное место, где он строится. Пока у занятия нет своей
 * страницы (`/games/<slug>` — #4272), викторина открывается по `/games?quiz=<id>`
 * (идентификатор первого выпуска, если он есть), остальные виды — каталогом `/games`.
 */
export function gameActivityHref(activity: Pick<GameActivity, 'kind' | 'id' | 'legacyId'>): string {
  return activity.kind === 'quiz' ? `/games?quiz=${gameSessionId(activity)}` : '/games'
}
