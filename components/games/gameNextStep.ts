import { buildQuestPath, buildTravelPath } from '@/utils/routePaths'
import type { GameActivity } from './gameActivity'
import type { GameEntry } from './gameActivityAddress'
import { gameActivityHref } from './gameActivityHref'
import { coloringRecommendationContext, isColoringSheet, pickColoringNextStep } from './gameColoringNextStep'

/** Один шаг блока «Что дальше» в финале (`games-round.md` → 3). */
export type GameNextStep =
  | { kind: 'article'; href: string; label: string | null }
  | { kind: 'quest'; href: string; label: string | null }
  | { kind: 'game'; href: string; activity: GameActivity; reason?: 'samePlace' | 'sameRoute' | 'compatibleAge' }
  | { kind: 'catalog'; href: string }

/**
 * Порядок (`games-round.md` → 3): пришли из статьи — вернуться к ней; иначе связанный квест;
 * иначе следующая игра той же ситуации по порядку каталога. Привязка к статье сама шагом не
 * становится: «Вернуться к статье» — только тому, кто из неё пришёл. `null` — шага нет, в финале
 * остаётся только ссылка «Все игры в дорогу».
 */
function boundNextStep(activity: GameActivity, entry: GameEntry | null): GameNextStep | null {
  const bindings = activity.bindings ?? []
  const travel = bindings.find(binding => binding.targetType === 'travel' && binding.travelSlug)
  // Ссылка из статьи без её адреса — к статье, к которой привязано занятие.
  const travelSlug = entry?.source === 'article' ? entry.travelSlug ?? travel?.travelSlug : null
  const articleHref = travelSlug ? buildTravelPath(travelSlug) : null
  if (articleHref) return { kind: 'article', href: articleHref, label: travel && travel.travelSlug === travelSlug ? travel.label : null }

  for (const binding of bindings) {
    const href = binding.targetType === 'quest' ? buildQuestPath(binding.questCityId, binding.targetId) : null
    if (href) return { kind: 'quest', href, label: binding.label }
  }

  return null
}

/** The article/quest action always takes precedence over a recommendation query. */
export function nextStepPublicContext(activity: GameActivity, entry: GameEntry | null) {
  return boundNextStep(activity, entry) ? null : coloringRecommendationContext(activity)
}

export function pickGameNextStep(
  activity: GameActivity,
  entry: GameEntry | null,
  catalog: readonly GameActivity[] | undefined,
  contextual?: readonly GameActivity[],
  contextualPending = false,
): GameNextStep | null {
  const bound = boundNextStep(activity, entry)
  if (bound) return bound
  if (isColoringSheet(activity)) {
    if (contextualPending) return null
    return pickColoringNextStep(activity, catalog, contextual)
  }

  // `print` ставится по наличию файла, а не по тому, где играют: по нему ищем, только если другой ситуации нет.
  const played = activity.situations.filter(situation => situation !== 'print')
  const situations = played.length > 0 ? played : activity.situations
  if (!catalog?.length || situations.length === 0) return null
  const start = catalog.findIndex(item => item.id === activity.id)
  const ordered = start < 0 ? catalog : [...catalog.slice(start + 1), ...catalog.slice(0, start)]
  const next = ordered.find(item => item.id !== activity.id &&
    item.situations.some(situation => situations.includes(situation)))
  // Следующая игра выбрана из каталога: её открытие считается заходом из каталога, а не прямым.
  return next ? { kind: 'game', href: gameActivityHref(next, { source: 'catalog' }), activity: next } : null
}
