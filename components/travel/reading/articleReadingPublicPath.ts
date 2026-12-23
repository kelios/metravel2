import { buildTravelPath } from '@/utils/routePaths'
import { resolveTravelPublicationStatus } from '@/utils/travelDraftStatus'
import type { Travel } from '@/types/types'

export type PublicArticleReadingTarget = { articleId: number; path: string }
const trueFlag = (value: unknown) => value === true || value === 1 || value === '1' || value === 'true'

/** Numeric authenticated previews and aliases are not the public article path. */
export function isPublicArticleReadingPath(path: string) {
  const match = /^\/travels\/([^/]+)$/.exec(path)
  if (!match) return false
  try {
    const slug = decodeURIComponent(match[1])
    return /^[\p{L}\p{N}_-]+$/u.test(slug) && !/^-?\d+$/.test(slug) && buildTravelPath(slug) === path
  } catch { return false }
}

export function publicArticleReadingTarget(travel: Pick<Travel, 'id' | 'slug' | 'publication_status' | 'publish' | 'moderation'>, pathname: string): PublicArticleReadingTarget | undefined {
  if (!Number.isSafeInteger(travel.id) || travel.id <= 0 || resolveTravelPublicationStatus(travel) !== 'published') return undefined
  if ((travel.publish != null && !trueFlag(travel.publish)) || (travel.moderation != null && !trueFlag(travel.moderation))) return undefined
  const path = buildTravelPath(travel.slug)
  if (!path || path !== pathname || !isPublicArticleReadingPath(path)) return undefined
  return { articleId: travel.id, path }
}

export function isActualPublicArticleReadingPath(path: string) {
  return typeof window !== 'undefined' && window.location.pathname === path && isPublicArticleReadingPath(path)
}
