import type { Href } from 'expo-router'

import type { TravelLinkGraphResult } from '@/utils/travelLinkGraph'
import { relatedBookForSource } from '@/services/book/readyBooks/related'

// Pure selector, kept apart from the component: the content section decides
// synchronously whether the article ends with a next action (and hides the
// register CTA), while the component itself loads in the deferred widgets chunk.
export type TravelArticleNextActionKind = { kind: 'book'; href: Href; title: string }
  | { kind: 'quest'; href: Href }
  | { kind: 'save' }

export function selectTravelArticleNextAction(travelId: number, graph?: TravelLinkGraphResult): TravelArticleNextActionKind | null {
  if (travelId === 169) {
    const pointId = 2633
    const book = relatedBookForSource({ pointId })
    return book ? { kind: 'book', href: `/books/${book.slug}?from=travel&stop=point-${pointId}`, title: book.title } : null
  }
  if (travelId === 384 && graph?.state === 'available' && graph.quests.some(
    ({ quest }) => quest.quest_id === 'krakow-zakrzowek' && Number(quest.city_id) === 1,
  )) return { kind: 'quest', href: '/quests/1/krakow-zakrzowek' }
  if (travelId === 465) return { kind: 'save' }
  return null
}
