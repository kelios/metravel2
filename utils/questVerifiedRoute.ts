import type { TranslationKey } from '@/i18n'
import { translate as i18nT } from '@/i18n'
import { formatDistanceMeters } from '@/utils/distanceCalculator'

import type { VerifiedQuestRoute } from './verifiedQuestRoute'

const MODE_KEYS: Record<VerifiedQuestRoute['mode'], TranslationKey> = {
  walk: 'questRouteStatic:modeWalk',
  bike: 'questRouteStatic:modeBike',
  mixed: 'questRouteStatic:modeMixed',
}

/** Confirmed facts only. A null obstacle is omitted, never rendered as “none” or “accessible”. */
export function verifiedRouteFacts(route: VerifiedQuestRoute | null | undefined): string[] {
  if (!route) return []
  const mode = i18nT(MODE_KEYS[route.mode])
  const facts = [route.distance_m === null
    ? mode
    : i18nT('questRouteStatic:distanceWithMode', { distance: formatDistanceMeters(route.distance_m), mode })]
  if (route.stairs !== null) facts.push(i18nT(route.stairs ? 'questRouteStatic:stairsYes' : 'questRouteStatic:stairsNo'))
  if (route.steep_slope !== null) facts.push(i18nT(route.steep_slope ? 'questRouteStatic:steepYes' : 'questRouteStatic:steepNo'))
  if (route.step_free !== null) facts.push(i18nT(route.step_free ? 'questRouteStatic:stepFreeYes' : 'questRouteStatic:stepFreeNo'))
  return facts
}

export function verifiedRouteSummary(route: VerifiedQuestRoute | null | undefined): string {
  return verifiedRouteFacts(route).join(' · ')
}
