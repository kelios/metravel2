import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { calculateDistance, calculateTravelTime, formatDistance, type Coordinates } from '@/utils/distanceCalculator'
import { formatDurationMinutes, formatQuestDurationMinutes, type DurationFormat } from '@/utils/durationFormat'

/**
 * Время в пути и длительность квеста в приложении (#3525): обёртки общего
 * форматтера `utils/durationFormat.js` с переводчиком и форматом числа
 * интерфейса. Серверная проекция страниц квестов зовёт тот же модуль напрямую.
 *
 * Отдельно от `utils/distanceCalculator.ts`: тот едет в eager-графе поиска и
 * списков ради `formatDistance`, а форматтер длительности нужен только квестам
 * и карте. В веб-графе `utils/durationFormat` импортирует только этот модуль
 * (тест `__tests__/utils/durationFormat.test.ts`), иначе у форматтера свой набор
 * чанков-потребителей и план слияния чанков перестраивается (ROUTE-BUNDLE-001).
 */

// Прямые ссылки, не стрелки-обёртки: `i18n/babel-reactive-locale-plugin.js`
// видит в объекте импорт `@/i18n` и считает экспорты ниже переводимыми
// (localeRevision в мемо, запрет вызова при загрузке модуля).
const APP_DURATION_FORMAT: DurationFormat = {
  t: i18nT as DurationFormat['t'],
  formatInteger,
}

/** Время в пути в минутах: меньше минуты (и 0) — «< 1 мин». */
export function formatTravelTime(minutes: number): string {
  return formatDurationMinutes(minutes, APP_DURATION_FORMAT)
}

/**
 * Длительность квеста из `duration_min`: 0 и пусто — «длина не указана», пустая
 * строка. Выбор квеста на хабе города получает её через `fmt.duration`.
 */
export function formatQuestDuration(minutes: number | null | undefined): string {
  return formatQuestDurationMinutes(minutes, APP_DURATION_FORMAT)
}

/** Расстояние и время в пути от точки до точки с готовыми текстами. */
export function getDistanceInfo(
  from: Coordinates | null,
  to: Coordinates,
  mode: 'car' | 'bike' | 'foot' = 'car',
): { distance: number; distanceText: string; travelTime: number; travelTimeText: string } | null {
  if (!from) return null

  const distance = calculateDistance(from, to)
  const travelTime = calculateTravelTime(distance, mode)

  return {
    distance,
    distanceText: formatDistance(distance),
    travelTime,
    travelTimeText: formatTravelTime(travelTime),
  }
}
