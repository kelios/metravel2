import type { AdventDoor } from '@/types/advent'
import { translate as i18nT } from '@/i18n'
import { adventTaskGame } from '@/utils/advent/adventGames'

// Отдельно от adventDoorVisuals: тот модуль берёт баннер главной, а игровой реестр ему не нужен.
/**
 * Что ждёт в дверце, без подарка (#3517): тизер «Завтра» называет тип задания.
 * Порядок: игра → загадка/карта по типу задания → тема дверцы. Ключи литералами —
 * статический аудит i18n видит только прямые вызовы со строкой.
 */
export const doorTaskLabel = (door: Pick<AdventDoor, 'kind' | 'task' | 'secret'>): string => {
  if (door.secret) return i18nT('adventStatic:tile.secret')
  switch (adventTaskGame(door.task)?.kind) {
    case 'match': return i18nT('adventStatic:next.kind.match')
    case 'pick': return i18nT('adventStatic:next.kind.pick')
    case 'selfcheck': return i18nT('adventStatic:next.kind.selfcheck')
    case 'wishlist': return i18nT('adventStatic:next.kind.wishlist')
    case 'fortune': return i18nT('adventStatic:next.kind.fortune')
    case 'reveal': return i18nT('adventStatic:next.kind.reveal')
    case 'bracket': return i18nT('adventStatic:next.kind.bracket')
    case 'story': return i18nT('adventStatic:next.kind.story')
    case 'truefalse': return i18nT('adventStatic:next.kind.truefalse')
    case 'thisorthat': return i18nT('adventStatic:next.kind.thisorthat')
    case 'estimate': return i18nT('adventStatic:next.kind.estimate')
    case 'order': return i18nT('adventStatic:next.kind.order')
    case 'memory': return i18nT('adventStatic:next.kind.memory')
    case 'oddone': return i18nT('adventStatic:next.kind.oddone')
    case 'yearcard': return i18nT('adventStatic:next.kind.yearcard')
    case 'yearshare': return i18nT('adventStatic:next.kind.yearshare')
    case 'scratch': return i18nT('adventStatic:next.kind.scratch')
    default: break
  }
  if (door.task.type === 'riddle') return i18nT('adventStatic:next.kind.riddle')
  if (door.task.type === 'geo') return i18nT('adventStatic:next.kind.geo')
  switch (door.kind) {
    case 'creative': return i18nT('adventStatic:next.kind.creative')
    case 'social': return i18nT('adventStatic:next.kind.social')
    case 'planning': return i18nT('adventStatic:next.kind.planning')
    case 'site-action': return i18nT('adventStatic:next.kind.siteAction')
    default: return i18nT('adventStatic:next.kind.gift')
  }
}

