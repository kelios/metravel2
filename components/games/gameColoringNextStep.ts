import type { GameActivity, GameActivityBinding } from './gameActivity'
import type { GameActivityContext } from './gameActivityApi'
import { gameActivityHref } from './gameActivityHref'
import { parseGameActivitySlug } from './gameActivityAddress'
import type { GameNextStep } from './gameNextStep'

export const isColoringSheet = (game: GameActivity) => game.kind === 'coloring' && game.sheetCount === null

const knownAge = (game: GameActivity) => game.ageMin !== null || game.ageMax !== null

/** A partially overlapping band is not appropriate for every child in the source band. */
export function coversColoringAge(source: GameActivity, candidate: GameActivity): boolean {
  if (!knownAge(source) || !knownAge(candidate)) return false
  return (candidate.ageMin ?? 0) <= (source.ageMin ?? 0)
    && (candidate.ageMax ?? Infinity) >= (source.ageMax ?? Infinity)
}

function publicContexts(game: GameActivity): GameActivityContext[] {
  return (['place', 'point', 'travel'] as const).flatMap(type =>
    (game.bindings ?? []).filter(binding => binding.targetType === type && validContextId(binding))
      .map(binding => ({ type, id: binding.targetId })))
}

function validContextId(binding: GameActivityBinding): boolean {
  return binding.targetType === 'place'
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(binding.targetId)
    : /^[1-9][0-9]*$/.test(binding.targetId)
}

/** At most one public query: strongest authored binding, never geolocation or personal trips. */
export function coloringRecommendationContext(game: GameActivity): GameActivityContext | null {
  return isColoringSheet(game) && knownAge(game) ? publicContexts(game)[0] ?? null : null
}

export function pinnedColoringContext(candidate: GameActivityContext | null, pinned: GameActivityContext | null): GameActivityContext | null {
  return candidate && (!pinned || (pinned.type === candidate.type && pinned.id === candidate.id)) ? candidate : null
}

type Relation = 'samePlace' | 'sameRoute' | 'compatibleAge'

function canLabelContext(game: GameActivity, type: GameActivityContext['type']): boolean {
  // Hidden answer games must not be suggested *because* their hidden target matches.
  if (game.kind === 'coloring') return true
  if (type === 'point') return false
  if (game.kind === 'worksheet' || (game.kind === 'mini-game' && game.engine === 'memory')) return true
  return game.kind === 'route-tasks' && type === 'travel'
}

function relation(source: GameActivityContext[], candidate: GameActivity): Relation | null {
  for (const context of source) {
    if (!canLabelContext(candidate, context.type)) continue
    const matched = candidate.match?.level === context.type && candidate.match.targetId === context.id
    const bound = candidate.bindings?.some(binding => binding.targetType === context.type && binding.targetId === context.id)
    if (matched || bound) return context.type === 'travel' ? 'sameRoute' : 'samePlace'
  }
  return null
}

export function pickColoringNextStep(source: GameActivity, catalog: readonly GameActivity[] | undefined,
  contextual: readonly GameActivity[] | undefined): GameNextStep {
  const contexts = publicContexts(source)
  const eligible = (game: GameActivity) => game.id !== source.id && !!parseGameActivitySlug(game.id) && coversColoringAge(source, game)
  // Catalog and context response can both have the same slug. Context metadata
  // is authoritative for relation; do not infer relation from title/country.
  const exactAge = (game: GameActivity) => game.ageMin === source.ageMin && game.ageMax === source.ageMax
  const exactFirst = (games: readonly GameActivity[]) => [...games.filter(exactAge), ...games.filter(game => !exactAge(game))]
  // Deduplicate every contextual slug before age eligibility; otherwise a
  // stale catalog twin can undo an authoritative age or relation correction.
  const seen = new Set<string>()
  const distinct = (games: readonly GameActivity[]) => games.filter(game => {
    if (seen.has(game.id)) return false
    seen.add(game.id)
    return true
  })
  const distinctContext = distinct(contextual ?? [])
  const distinctCatalog = distinct(catalog ?? [])
  const contextualCandidates = exactFirst([...distinctContext, ...distinctCatalog].filter(eligible))
  for (const reason of ['samePlace', 'sameRoute'] as const) {
    const next = contextualCandidates.find(game => relation(contexts, game) === reason)
    if (next) return { kind: 'game', href: gameActivityHref(next, { source: 'catalog' }), activity: next, reason }
  }
  // Fall back to the general age-compatible catalog, not to an answer-bearing
  // contextual match. Do not promise that its place is different or nearby.
  const next = exactFirst(distinctCatalog.filter(eligible))[0]
  return next ? { kind: 'game', href: gameActivityHref(next, { source: 'catalog' }), activity: next, reason: 'compatibleAge' }
    : { kind: 'catalog', href: '/games' }
}
