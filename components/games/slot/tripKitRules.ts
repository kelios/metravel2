import type { GameActivity } from '../gameActivity'
import { activityMatchTier } from './activitySlotRules'

/**
 * «Набор в дорогу» планировщика (#4282, макет `docs/design/games-in-trip.md` → 3.3). Чистые
 * правила: какие занятия входят в набор, кого они устраивают и что сказать про маршрут.
 * Источник — тот же блок занятий с контекстом `trip` и общими наборами (`universal=1`).
 */

/** «Кто едет»: дети 8–10, вдвоём, компанией; `null` — выбор не сделан, фильтра нет. */
export type TripKitCompany = 'kids' | 'couple' | 'friends'

export const TRIP_KIT_COMPANIES: readonly TripKitCompany[] = ['kids', 'couple', 'friends']

const KIDS_AGE = { min: 8, max: 10 } as const

/** Стабильный ключ занятия в наборе: снятые пункты хранятся по нему. */
export function tripKitKey(activity: Pick<GameActivity, 'kind' | 'id'>): string {
  return `${activity.kind}:${activity.id}`
}

/**
 * Подходит ли занятие компании. Пустая аудитория — «для всех»: такое занятие не отсекается.
 * Возраст и число игроков проверяются, только когда они у занятия указаны.
 */
export function fitsTripCompany(activity: GameActivity, company: TripKitCompany | null): boolean {
  if (!company) return true
  const audience = activity.audience
  const { min, max } = activity.players
  if (company === 'kids') {
    if (audience.length > 0 && !audience.includes('kids') && !audience.includes('family')) return false
    if (activity.ageMin !== null && activity.ageMin > KIDS_AGE.max) return false
    return activity.ageMax === null || activity.ageMax >= KIDS_AGE.min
  }
  if (company === 'couple') {
    if (audience.length > 0 && !audience.includes('couple')) return false
    return min <= 2 && (max === null || max >= 2)
  }
  if (audience.length > 0 && !audience.includes('friends') && !audience.includes('family')) return false
  return max === null || max >= 3
}

export type TripKit = {
  /** Занятия по маршруту: точки, статьи, места поездки и их страна. */
  route: GameActivity[]
  /** Общие наборы без привязки — для машины и любой дороги. */
  universal: GameActivity[]
  /**
   * У маршрута есть свои занятия (точное или местное совпадение). Без них набор честно
   * говорит «по вашему маршруту пока нет раскрасок» и показывает только общие игры:
   * викторина страны одна в набор не попадает (макет, 3.1).
   */
  hasRouteMatches: boolean
  /**
   * В наборе есть что показать до выбора «кто едет». Нет — набор «пока недоступен»: страна
   * без своих занятий маршрута и без общих наборов не даёт ни одной группы (макет, 3.1).
   */
  available: boolean
  /** Итог по включённым пунктам: занятий и листов для печати. */
  totals: { activities: number; sheets: number }
}

/**
 * Состав набора. Принимает занятия, уже отобранные правилами поверхности `trip`; ничего не
 * выдумывает: пустой ответ даёт пустой набор. `removed` — снятые пользователем ключи, они
 * остаются в списке (их можно вернуть), но не входят в итог.
 */
export function buildTripKit(
  activities: readonly GameActivity[],
  { company, removed }: { company: TripKitCompany | null; removed: readonly string[] },
): TripKit {
  const hasRouteMatches = activities.some(activity => {
    const tier = activityMatchTier(activity)
    return tier === 'exact' || tier === 'local'
  })
  const candidates = hasRouteMatches ? activities : activities.filter(activity => activityMatchTier(activity) === 'universal')
  const fitting = candidates.filter(activity => fitsTripCompany(activity, company))
  const route = fitting.filter(activity => activityMatchTier(activity) !== 'universal')
  const universal = fitting.filter(activity => activityMatchTier(activity) === 'universal')
  const removedSet = new Set(removed)
  const included = [...route, ...universal].filter(activity => !removedSet.has(tripKitKey(activity)))
  return {
    route,
    universal,
    hasRouteMatches,
    available: candidates.length > 0,
    totals: { activities: included.length, sheets: included.filter(activity => Boolean(activity.printUrl)).length },
  }
}
