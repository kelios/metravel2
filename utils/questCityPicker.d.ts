import type { QuestCityRouteArticle } from './questCityRouteArticles'

export type { QuestCityRouteArticle }

export type QuestPickerAgeId = 'age-5-7' | 'age-8-10' | 'age-11-14' | 'teens' | 'kids'
export type QuestPickerLengthId = 'short' | 'medium' | 'long'

export type QuestCityPickerEntry = {
  questId: string
  cityId: string
  title: string
  ageId: QuestPickerAgeId | null
  lengthId: QuestPickerLengthId | null
  durationMin: number
  points: number
}

export type QuestCityPickerModel = {
  entries: QuestCityPickerEntry[]
  single: boolean
  /** Пусто — переключатель возраста не нужен. */
  ageOptions: QuestPickerAgeId[]
  /** Пусто — переключатель длины не нужен. */
  lengthOptions: QuestPickerLengthId[]
  /** Статья-маршрут автора о самом городе; нет — блок ссылки не показывается. */
  routeArticle: QuestCityRouteArticle | null
}

export type QuestCityPickerSelection = {
  age?: QuestPickerAgeId | null
  length?: QuestPickerLengthId | null
}

type QuestCityPickerParams = Record<string, string | number | boolean | null | undefined>

export type QuestCityPickerFormat = {
  t: (key: string, params?: QuestCityPickerParams) => string
  tp: (key: string, count: number, params?: QuestCityPickerParams) => string
  formatInteger: (value: number) => string
  /** Длительность квеста в минутах; 0 и пусто — пустая строка (`formatQuestDuration` из `utils/travelTime`). */
  duration: (minutes: number) => string
}

export const QUEST_PICKER_AGE_IDS: readonly QuestPickerAgeId[]
export const QUEST_PICKER_LENGTH_IDS: readonly QuestPickerLengthId[]
export const QUEST_CITY_ROUTE_ARTICLES: Readonly<Record<string, QuestCityRouteArticle>>

export function buildQuestCityPicker(city: { segment?: string; quests?: readonly unknown[] } | null | undefined): QuestCityPickerModel
export function resolveQuestCityPickerQuery(query: URLSearchParams, picker: QuestCityPickerModel): { age: QuestPickerAgeId | null; length: QuestPickerLengthId | null; canonicalAge: QuestPickerAgeId | null; canonicalLength: QuestPickerLengthId | null; needsCleanup: boolean }
export function filterQuestCityPicker(
  entries: readonly QuestCityPickerEntry[],
  selection?: QuestCityPickerSelection | null,
): QuestCityPickerEntry[]
export function questPickerAgeId(tags: unknown): QuestPickerAgeId | null
export function questPickerLengthId(durationMin: number): QuestPickerLengthId | null
export function questCityPickerAgeLabel(ageId: QuestPickerAgeId | null, fmt: QuestCityPickerFormat): string
export function questCityPickerLengthLabel(lengthId: QuestPickerLengthId | null, fmt: QuestCityPickerFormat): string
export function questCityPickerFacts(
  entry: QuestCityPickerEntry,
  fmt: QuestCityPickerFormat,
  options?: { single?: boolean; showUnknownAge?: boolean },
): string
export function questCityPickerTitle(
  picker: Pick<QuestCityPickerModel, 'single'>,
  cityName: string,
  fmt: QuestCityPickerFormat,
): string

export function questCityTransportText(questId: string, t: QuestCityPickerFormat['t'], details?: boolean): string
