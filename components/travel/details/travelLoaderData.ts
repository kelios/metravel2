import { createContext, useContext } from 'react'
import type { Travel } from '@/types/types'
import type { TravelLinkGraphResult } from '@/utils/travelLinkGraph'
import type { TravelArticlePracticalDetails } from './travelArticlePracticalDetails'

export type TravelLoaderPayload = {
  travel: Travel
  routeKey: string
  mediaPartial: boolean
  serverDescriptionSanitized: boolean
  /** FAQPage from the author's description before sanitizing strips data-faq/itemprop. */
  faqJsonLd?: Record<string, unknown> | null
  linkGraph?: TravelLinkGraphResult
  articlePracticalDetails?: TravelArticlePracticalDetails
  /** #3237: соцсети автора из публичного профиля для `author.sameAs`. */
  authorSameAs?: string[]
  /**
   * #3563: календарный день серверного рендера (`YYYY-MM-DD`, Минск). Компоненты,
   * зависящие от даты, рисуют по нему первый кадр — тот же в HTML и при гидратации,
   * а местную дату клиента применяют после монтирования.
   */
  renderedOn?: string
} | null

export const TravelLoaderDataContext = createContext<TravelLoaderPayload>(null)

export function useTravelLoaderPayload(): TravelLoaderPayload {
  return useContext(TravelLoaderDataContext)
}
