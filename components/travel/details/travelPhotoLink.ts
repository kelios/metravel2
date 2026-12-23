import { SITE_CANONICAL_ORIGIN, buildTravelPath } from '@/utils/routePaths'
import { resolveTravelPublicationStatus, type TravelPublicationFields } from '@/utils/travelDraftStatus'

type Photo = { photoId?: unknown; url?: unknown }
const ARTICLE_PATH = /^\/travels\/[a-z0-9][a-z0-9-]{0,249}$/i
const photoId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** Only a published, indexable article can produce a shareable photo link. */
export function publicPhotoArticlePath(travel: TravelPublicationFields & { slug?: unknown }): string | null {
  if (resolveTravelPublicationStatus(travel) !== 'published' ||
      [travel.publish, travel.moderation].some(flag => flag === false || flag === 0 || flag === '0' || flag === 'false')) return null
  const path = buildTravelPath(travel.slug)
  return path && ARTICLE_PATH.test(path) && !/^\/travels\/\d+$/.test(path) ? path : null
}

function photoIndex(images: readonly Photo[], id: number): number | null {
  const matches = images.flatMap((image,index) => photoId(image.photoId) && image.photoId === id ? [index] : [])
  if(matches.length!==1)return null
  const url=images[matches[0]]?.url
  return typeof url==='string' && url.trim() ? matches[0] : null
}

export function publicGalleryPhotoLink(path: string | null, images: readonly Photo[], index: number): string | null {
  const image = images[index]
  if (!path || !ARTICLE_PATH.test(path) || /^\/travels\/\d+$/.test(path) ||
      !photoId(image?.photoId) || photoIndex(images,image.photoId) !== index) return null
  // Never encode a media URL, a fallback slide index, or the user's search query.
  return `${SITE_CANONICAL_ORIGIN}${path}#photo-${image.photoId}`
}

/** null: not our fragment. Deleted/invalid/ambiguous photo returns to first available frame. */
export function resolveGalleryPhotoFragment(path: string | null, pathname: string, hash: string, images: readonly Photo[]): number | null {
  if (!path || path !== pathname || !ARTICLE_PATH.test(path) || /^\/travels\/\d+$/.test(path) || !hash.startsWith('#photo-')) return null
  const match = /^#photo-([1-9]\d*)$/.exec(hash)
  const id = match ? Number(match[1]) : null
  const first=Math.max(0,images.findIndex(image=>typeof image.url==='string' && image.url.trim()))
  return photoId(id) ? photoIndex(images,id) ?? first : first
}

/** Preserve original-gallery identity when the viewer drops unavailable frames. */
export function fullscreenArticlePhotoFrames(path: string | null, images: readonly (Photo & {caption?:unknown})[]) {
  return images.flatMap((image,index) => {
    if(typeof image.url!=='string' || !image.url.trim())return []
    const caption=typeof image.caption==='string'?image.caption:''
    return [{sourceIndex:index,
      image:{url:image.url,id:photoId(image.photoId)?image.photoId:undefined,caption,alt:caption.trim()||undefined},
      link:publicGalleryPhotoLink(path,images,index)}]
  })
}
