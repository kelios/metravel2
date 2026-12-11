import type { Travel } from '@/types/types'
import { getAttribute, tokenizeHtml } from '@/utils/htmlTokens'
import { resolveServerRichTextHtml } from '@/utils/serverSafeHtml'

const KRAKOW_PARKS_SOURCE = 'https://zzm.krakow.pl/pl/'
const CAR_TRANSPORT_ID = 1

export type TravelArticlePracticalDetails = {
  byCar: boolean
  sourceUrl?: string
}

export function selectTravelArticlePracticalDetails(travel: Pick<Travel, 'id' | 'transports' | 'description' | 'rich_text'>): TravelArticlePracticalDetails | null {
  if (travel.id === 334 || travel.id === 335) {
    const byCar = Array.isArray(travel.transports)
      && travel.transports.some((id) => id === CAR_TRANSPORT_ID || id === String(CAR_TRANSPORT_ID))
    return byCar ? { byCar } : null
  }
  if (travel.id !== 737) return null

  // Surface the source the author chose. A removal on the article also
  // removes the shortcut, so it cannot outlive the editorial statement.
  const source = resolveServerRichTextHtml(travel.rich_text?.description, travel.description)
  if (typeof source.html !== 'string' || !source.html.includes(KRAKOW_PARKS_SOURCE)) return null
  const containsAuthorLink = tokenizeHtml(source.html).some((token) => (
    token.kind === 'start'
    && token.name === 'a'
    && getAttribute(token.attrs, 'href') === KRAKOW_PARKS_SOURCE
  ))
  return containsAuthorLink ? { byCar: false, sourceUrl: KRAKOW_PARKS_SOURCE } : null
}
