import { parseGameActivitySlug } from '@/components/games/gameActivityAddress'
import type { GameActivity, GameActivityKind } from '@/components/games/gameActivity'
import { isActivityShownInLocale } from '@/components/games/slot/activitySlotRules'

/**
 * Отбор занятий для секции «Игры в дорогу» на главной (#4283). Чистая функция над общим
 * каталогом (`useGameCatalog`: записи `GET /api/games/activities/` в порядке редакции,
 * затем занятия манифеста первого выпуска).
 *
 * Правило (макет `docs/design/games-in-trip.md` → 3.2, 3.3 «Главная»):
 * - только виды, у которых есть своя страница и которые играются без статьи: викторина,
 *   колода, раскраска. Задания по маршруту привязаны к точкам статьи и вне неё не читаются;
 * - занятие без годного адреса `/games/<slug>` не показывается: карточка главной — ссылка
 *   на страницу занятия, а не в каталог;
 * - язык — как у блока «В дорогу» (правило 4): языконезависимое занятие или занятие на
 *   языке интерфейса. У главной своего языка содержания нет;
 * - не больше трёх; сначала по одному занятию каждого вида в порядке каталога, затем
 *   остальные по порядку. Итог идёт в порядке каталога: порядок задаёт редакция.
 */

export const HOME_GAMES_MAX = 3

const HOME_GAME_KINDS: readonly GameActivityKind[] = ['quiz', 'deck', 'coloring']

export function selectHomeGames(
  activities: readonly GameActivity[],
  uiLocale: string,
  max: number = HOME_GAMES_MAX,
): GameActivity[] {
  const seen = new Set<string>()
  const eligible = activities.filter(activity => {
    const key = `${activity.kind}:${activity.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return HOME_GAME_KINDS.includes(activity.kind) &&
      parseGameActivitySlug(activity.id) !== null &&
      isActivityShownInLocale(activity, uiLocale)
  })
  const limit = Math.max(0, max)
  const picked = new Set<number>()
  const kinds = new Set<GameActivityKind>()
  eligible.forEach((activity, index) => {
    if (picked.size < limit && !kinds.has(activity.kind)) {
      kinds.add(activity.kind)
      picked.add(index)
    }
  })
  eligible.forEach((_, index) => {
    if (picked.size < limit) picked.add(index)
  })
  return eligible.filter((_, index) => picked.has(index))
}
