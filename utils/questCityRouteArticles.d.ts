export type QuestCityRouteArticle = { readonly id: number; readonly slug: string }

export const QUEST_CITY_ROUTE_ARTICLES: Readonly<Record<string, QuestCityRouteArticle>>

/** Статья-маршрут хаба по сегменту города; нет записи — `null`. */
export function questCityRouteArticle(segment: string | null | undefined): QuestCityRouteArticle | null
