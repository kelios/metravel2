export function normalizeQuestTags(value: unknown): Record<string, boolean> | null;
export function questTagNames(value: unknown): string[] | undefined;
export function enabledQuestTags(value: unknown): string[];
export const BIKE_QUEST_TAG_SLUGS: readonly string[];
export function hasBikeQuestTag(value: unknown): boolean;
export const TICKET_REQUIRED_QUEST_TAG_SLUGS: readonly string[];
export function isTicketRequiredQuest(value: unknown): boolean;
