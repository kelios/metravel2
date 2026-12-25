import type { PublishedBook } from './publication'
import type { ReadyBookSummary } from './bookMetadata'
import { editionFamily, editionIdentity } from './editionFamily'
import { bookPreview } from './preview'

// The metadata loader verifies legacy place editions against an explicit
// catalogue kind, but returns the unchanged archived JSON (kind may be absent).
function isPlaceMetadata(book: PublishedBook): book is Extract<PublishedBook, { kind: 'places' }> {
  return book.kind === 'places' || book.kind === undefined
}

export function comparableStyles(book: PublishedBook, candidates: readonly ReadyBookSummary[]): ReadyBookSummary[] {
  if (!isPlaceMetadata(book) || ('sourceContract' in book && book.sourceContract === 'thematic-v1')) return []
  const seen = new Set([editionIdentity(book)])
  const result: ReadyBookSummary[] = []
  for (const candidate of candidates) {
    if (candidate.kind !== 'places' || editionFamily(candidate) !== editionFamily(book) || seen.has(editionIdentity(candidate))) continue
    seen.add(editionIdentity(candidate)); result.push(candidate)
    if (result.length === 3) break
  }
  return result
}

export function comparableStopPage(book: PublishedBook, reference: PublishedBook, stopId: string, profileId: string) {
  if (!isPlaceMetadata(book) || !isPlaceMetadata(reference) || ('sourceContract' in book && book.sourceContract === 'thematic-v1') || ('sourceContract' in reference && reference.sourceContract === 'thematic-v1') || editionFamily(book) !== editionFamily(reference)) return null
  const stop = reference.stops.find(item => item.id === stopId)
  const target = book.stops.find(item => item.id === stopId)
  if (!stop || !target || !Number.isSafeInteger(stop.pointId) || !stop.pointId || stop.pointId !== target.pointId || !book.profiles.some(profile => profile.id === profileId)) return null
  try {
    const preview = bookPreview(book, profileId, 'body')
    const page = preview.pages.find(item => item.number === target.page)
    return page ? { stop: target, page } : null
  } catch { return null }
}
