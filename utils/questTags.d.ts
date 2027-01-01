export function normalizeQuestTags(value: unknown): Record<string, boolean> | null;
export function questTagNames(value: unknown): string[] | undefined;
export function enabledQuestTags(value: unknown): string[];
export const BIKE_QUEST_TAG_SLUGS: readonly string[];
export function hasBikeQuestTag(value: unknown): boolean;
export const TICKET_REQUIRED_QUEST_TAG_SLUGS: readonly string[];
export function isTicketRequiredQuest(value: unknown): boolean;

export type QuestAdmission = {
  ticketRequired: boolean | undefined;
  checkHours: boolean;
};

export function resolveQuestAdmission(input: {
  tags?: unknown;
  cityTags?: unknown;
  classificationIncomplete?: boolean;
  steps: readonly {
    id?: string | number;
    step_id?: string | null;
    is_intro?: boolean;
    pointRole?: string;
    poiInfo?: { openingHours?: string } | null;
    point_role?: string | null;
    poi_info?: { opening_hours?: string | null } | null;
  }[];
}): QuestAdmission;
