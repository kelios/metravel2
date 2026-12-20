export const QUEST_CITY_WALK_LEAD: string
export const QUEST_CITY_FIRST_CHOICE_HEADING: string
export const QUEST_CITY_FIRST_CHOICE_CTA: string
type QuestCityInput = { segment?: string; quests?: readonly unknown[] } | null | undefined
export function buildQuestCityFirstChoices(city: QuestCityInput, options?: { includeExpansion?: boolean }): Array<{ path: string; label: string }>
