import { resolveTravelPublicationStatus, type TravelPublicationFields } from '@/utils/travelDraftStatus'
import { buildTravelPath } from '@/utils/routePaths'

const trueFlag = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true'

/** Practical memo only for public articles. As in public reading tools, explicit
 * legacy flags must not contradict a canonical published status. */
export function isPublicPracticalMemoTravel(travel: TravelPublicationFields): boolean {
  return resolveTravelPublicationStatus(travel) === 'published'
    && (travel.publish == null || trueFlag(travel.publish))
    && (travel.moderation == null || trueFlag(travel.moderation))
}

/** Only the exact canonical slug route, not a numeric/aliased preview. */
export function isPublicPracticalMemoRoute(travel: TravelPublicationFields & { slug?: unknown }, pathname: string): boolean {
  const { slug } = travel
  if (typeof slug !== 'string' || !/^[\p{L}\p{N}_-]+$/u.test(slug) || /^-?\d+$/.test(slug)) return false
  return isPublicPracticalMemoTravel(travel) && buildTravelPath(slug) === pathname
}
