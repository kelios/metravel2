import type Feather from '@expo/vector-icons/Feather'

import type { AdventDoor, AdventDoorKind, AdventDoorState } from '@/types/advent'
import { isoDateToLocalMidnight } from '@/constants/advent'
import { translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'

export type FeatherName = keyof typeof Feather.glyphMap

/** Рождественская бонусная дверца 25.12 дарит открытку (#3482, B5). */
export const ADVENT_POSTCARD_DAY = 25

/** «1 декабря» — дата дверцы в языке интерфейса. */
export const formatDoorDate = (iso: string): string =>
  formatDate(isoDateToLocalMidnight(iso), { day: 'numeric', month: 'long' })

/**
 * Имя дверцы для человека: «Дверца 12» у основной, «Бонусная дверца 31 декабря»
 * у бонусной. Номера 25–27 у бонусов внутренние — на доме их нет, и пользователю
 * они ничего не говорят (UX-ревью 28.11). Всё, что называет дверцу в тексте
 * (отсчёт, дверца дня, лист, баннер главной, подписи для диктора), берёт имя отсюда.
 */
export const doorName = (door: Pick<AdventDoor, 'day' | 'date' | 'bonus'>): string =>
  door.bonus
    ? i18nT('adventStatic:tile.bonusName', { value1: formatDoorDate(door.date) })
    : i18nT('adventStatic:tile.day', { value1: door.day })

/** Подарок дверцы дня: секретная показывает «Секрет», пока её не открыли. */
export const todayDoorGiftTitle = (door: Pick<AdventDoor, 'secret' | 'gift'> & { state: AdventDoorState }): string =>
  door.secret && door.state !== 'opened' && door.state !== 'done' ? i18nT('adventStatic:tile.secret') : door.gift.title

/** Иконка типа дверцы — для открытых плиток и шапки листа. */
export const KIND_ICONS: Record<AdventDoorKind, FeatherName> = {
  content: 'gift',
  'site-action': 'compass',
  riddle: 'help-circle',
  geo: 'map-pin',
  creative: 'camera',
  social: 'users',
  planning: 'calendar',
}

export const STATE_ICONS: Record<AdventDoorState, FeatherName> = {
  locked: 'lock',
  available: 'gift',
  opened: 'unlock',
  done: 'check-circle',
}

export const stateLabel = (state: AdventDoorState): string => {
  switch (state) {
    case 'locked':
      return i18nT('adventStatic:tile.locked', { value1: '' }).trim()
    case 'available':
      return i18nT('adventStatic:tile.available')
    case 'opened':
      return i18nT('adventStatic:tile.opened')
    default:
      return i18nT('adventStatic:tile.done')
  }
}

/**
 * Как окно выглядит на доме (#3516). Состояние дверцы одно, но для глаза важно
 * больше: пропущенная дверца (`available` с прошлой датой) открывается сейчас,
 * будущая — нет, а выполненная отличается от просто открытой. Без даты дня
 * (до гидратации, админ-превью) «пропущено» не выводим.
 */
export type AdventWindowLook = 'future' | 'ready' | 'missed' | 'opened' | 'done'

export const windowLook = (door: Pick<AdventDoor, 'date'> & { state: AdventDoorState }, todayIso: string | null): AdventWindowLook => {
  switch (door.state) {
    case 'locked':
      return 'future'
    case 'available':
      return todayIso !== null && door.date < todayIso ? 'missed' : 'ready'
    case 'opened':
      return 'opened'
    default:
      return 'done'
  }
}

/** Значок у номера окна: только там, где он что-то сообщает. */
export const WINDOW_LOOK_ICONS: Partial<Record<AdventWindowLook, FeatherName>> = {
  missed: 'rotate-ccw',
  done: 'check',
}

export const windowLookLabel = (look: AdventWindowLook, state: AdventDoorState): string =>
  look === 'missed' ? i18nT('adventStatic:tile.missed') : stateLabel(state)

/** Вехи шкалы прогресса (#3516): неделя, две недели, весь декабрь. */
export const ADVENT_MILESTONES = [7, 14, 24] as const

