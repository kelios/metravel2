export type QuestPoiPriceKind = 'ticket' | 'price'

export function questPoiPriceKind(
  poi: { is_museum?: unknown; isMuseum?: unknown } | null | undefined,
): QuestPoiPriceKind
