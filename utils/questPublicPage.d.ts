import type { SupportedLocale } from '@/i18n/config';

export type QuestPublicRoute = {
  kind: 'detail' | 'city' | 'country'; locale: SupportedLocale; path: string;
  city?: string; slug?: string; country?: string;
};
export type QuestPublicSectionKind = 'route' | 'quest-links' | 'nearby-cities' | 'travels' | 'back';
export type QuestNextLinkKind = 'city-quests' | 'city-quest' | 'nearby-city-quest';
export type QuestPublicItem = { linkKind?: QuestNextLinkKind; title: string; text: string; facts: string; path: string | null; lang: SupportedLocale | null };
export type QuestPublicPage = {
  meta: { title: string; description: string; canonical: string; image: string | null; tourist_type?: string | null; city_name?: string | null };
  heading: string; kicker: string; lead: string; paragraphs: string[]; facts: string[];
  sections: { kind?: QuestPublicSectionKind; heading: string; paragraphs: string[]; items: QuestPublicItem[] }[];
};
/** Backend route facts of a published detail (#3317); `null` on landings and unknown details. */
export type QuestTripFacts = {
  duration_min: number | null; distance_m: number | null;
  start: { lat: number; lng: number } | null; is_free: boolean;
};
export type QuestPublicProjection = {
  schema_version: 2; state: 'available'; kind: QuestPublicRoute['kind']; locale: SupportedLocale;
  publication_id: string; corpus_revision: string; source_revision: string; content_revision: string;
  city_id: number | null; quest_slug: string | null; country_code: string | null;
  canonical_path: string; ru_source_path: string | null; trip_facts: QuestTripFacts | null;
  versions: { locale: SupportedLocale; path: string; content_revision: string }[];
  quality: { indexable: boolean; word_count: number; own_fivegram_ratio: number | null };
  page: QuestPublicPage;
};
export function parseQuestPublicRoute(pathname: string): QuestPublicRoute | null;
export function safePublicPath(value: unknown): boolean;
export function safePublicImageUrl(value: unknown): boolean;
export function validateQuestPublicProjection(raw: unknown, route: QuestPublicRoute): QuestPublicProjection | null;
