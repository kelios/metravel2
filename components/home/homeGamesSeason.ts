/**
 * Сезонный заголовок секции «Игры в дорогу» на главной (#4283). Чистая функция местной
 * календарной даты: окна каникул и длинных выходных, когда семьи чаще всего в дороге.
 * Вне окон — общий заголовок «Игры в дорогу».
 *
 * Окна приближены к школьным каникулам Беларуси и Польши без привязки к году и стране:
 * сайт один на все языки, а точные даты каникул различаются по стране и году. Таблица —
 * предложение исполнителя; правило выбора утверждает владелица (Task Contract #4283),
 * от её ответа меняются только строки `HOME_GAMES_SEASONS`.
 */

export type HomeGamesSeason = 'winter' | 'spring' | 'may' | 'summer' | 'autumn'

type MonthDay = readonly [month: number, day: number]

/** Окно включительно, месяцы с единицы; окно может переходить через Новый год. */
export const HOME_GAMES_SEASONS: readonly { season: HomeGamesSeason; from: MonthDay; to: MonthDay }[] = [
  { season: 'winter', from: [12, 20], to: [1, 11] },
  { season: 'spring', from: [3, 21], to: [4, 6] },
  { season: 'may', from: [4, 28], to: [5, 11] },
  { season: 'summer', from: [6, 1], to: [8, 31] },
  { season: 'autumn', from: [10, 25], to: [11, 9] },
]

const ordinal = ([month, day]: MonthDay) => month * 100 + day

/** Сезон местного дня `date` или `null` — день вне окон, заголовок общий. */
export function homeGamesSeason(date: Date): HomeGamesSeason | null {
  const today = ordinal([date.getMonth() + 1, date.getDate()])
  for (const { season, from, to } of HOME_GAMES_SEASONS) {
    const start = ordinal(from)
    const end = ordinal(to)
    const inside = start <= end ? today >= start && today <= end : today >= start || today <= end
    if (inside) return season
  }
  return null
}
