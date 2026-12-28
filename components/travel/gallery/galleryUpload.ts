import { isOfflineLikeError } from '@/api/clientErrors'
import { adaptPhotoUploadResponse } from '@/api/photoUploadResponse'
import { parseHttpStatus } from '@/utils/transportErrors'
import { canonicalizeUrlForDedupe, dedupeGalleryItems, isBackendImageId, normalizeDisplayUrl } from './utils'
import type { GalleryItem, GalleryFailure } from './types'

interface UploadImageResponse {
  url?: unknown
  path?: unknown
  file_url?: unknown
  id?: unknown
  caption?: unknown
  data?: { url?: unknown; id?: unknown; caption?: unknown }
  [key: string]: unknown
}

export const verifiedResponseId = (value: unknown) => (
  (typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)))
  || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
) ? String(value) : null

// Only local slots are omitted. An uploaded photo without a verified id
// blocks the entire reorder. A failed preview does not change server identity.
export function getGalleryOrderId(item: GalleryItem) {
  if (item.isUploading || item.failure) return undefined
  return verifiedResponseId(item.id)
}

export const resolveUploadResponse = (response: UploadImageResponse, placeholderId: string) => {
  if (adaptPhotoUploadResponse(response).kind !== 'uploaded') return null
  const urls = (values: unknown[]): string[] => values.filter(value => value != null).map(value => {
    const parsed = adaptPhotoUploadResponse({ url: value })
    if (parsed.kind !== 'uploaded') throw new Error('Invalid upload URL')
    return normalizeDisplayUrl(parsed.rawUrl)
  })
  const flatUrls = urls([response?.url, response?.path, response?.file_url])
  const nestedUrls = urls([response?.data?.url])
  const uniqueUrls = new Set([...flatUrls, ...nestedUrls])
  if (uniqueUrls.size !== 1) throw new Error('Ambiguous or missing upload URL')
  const rawIds = [response?.id, response?.data?.id].filter(value => value != null)
  const ids = rawIds.map(verifiedResponseId)
  if (rawIds.length > 1 && (!ids[0] || ids[0] !== ids[1])) throw new Error('Ambiguous upload ID')
  // Only an ID with a URL from the same response shape is a confirmed record.
  const id = (flatUrls.length ? verifiedResponseId(response?.id) : null)
    ?? (nestedUrls.length ? verifiedResponseId(response?.data?.id) : null)
    ?? placeholderId
  const caption = typeof response.caption === 'string' ? response.caption
    : typeof response.data?.caption === 'string' ? response.data.caption : ''
  return { id, url: [...uniqueUrls][0], caption }
}

// Once sent, a network error or a 5xx cannot prove whether the photo exists.
export function classifyUploadFailure(error: unknown, dispatched: boolean): GalleryFailure {
  const status = parseHttpStatus(error)
  if (status === 429 || (!dispatched && status === null && isOfflineLikeError(error))) return 'retry'
  if (status && [400, 413, 415, 422].includes(status)) return 'replace'
  if (status && [401, 403, 404, 409].includes(status)) return 'failed'
  return 'unknown'
}

// Only id, URL and caption survive a form echo. Keep local rows in their slots.
export function mergeGallerySlots(previous: GalleryItem[], confirmed: GalleryItem[], travelId: string) {
  const next = [...confirmed]
  previous.forEach((item, index) => {
    if (!item.isUploading && !item.failure) return
    if (item.uploadTravelId && travelId && item.uploadTravelId !== travelId) return
    next.splice(index, 0, item)
  })
  return next
}

// A retried upload may resolve to a later, already saved photo. Its existing
// slot and edited caption take precedence over the new response.
export function confirmGallerySlot(rows: GalleryItem[], key: string, photo: GalleryItem) {
  const identity = canonicalizeUrlForDedupe(photo.url)
  const existing = rows.some(item => item.url && isBackendImageId(item.id) &&
    (item.id === photo.id || canonicalizeUrlForDedupe(item.url) === identity))
  if (existing) return rows.filter(item => item.id !== key)
  return dedupeGalleryItems(rows.map(item => item.id === key
    ? { ...photo, stableKey: key, hasLoaded: false } : item))
}
