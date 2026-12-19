export const MAX_ARTICLE_PLACES: number
export type TravelArticlePlace = {
  '@type': 'Place'
  name: string
  geo: { '@type': 'GeoCoordinates'; latitude: number; longitude: number }
}
export function buildTravelArticlePlaces(travel: object | null | undefined): TravelArticlePlace[]
