/* global module */

// Quest.tags is a JSONField(default=list) on the backend: untouched rows keep a
// list of slugs, rows edited in the admin carry a `{tag: true}` map. This is the
// one reading of both shapes, shared by the SSR discovery projection and the app
// adapters, so a list never turns into index keys `'0'..'n'` on one side only.

/** List of strings or map → `{tag: boolean}`; absent → `{}`; any other shape → null. */
function normalizeQuestTags(value) {
  if (value == null) return {};
  if (Array.isArray(value)) {
    return value.every((tag) => typeof tag === 'string') ? Object.fromEntries(value.map((tag) => [tag, true])) : null;
  }
  if (typeof value !== 'object') return null;
  return Object.fromEntries(Object.entries(value).map(([tag, enabled]) => [tag, Boolean(enabled)]));
}

/** Enabled tag slugs — what a rule over tags reads: a `{tag: false}` entry, absent tags and unknown shapes give none. */
function enabledQuestTags(value) {
  return Object.entries(normalizeQuestTags(value) ?? {}).filter(([, enabled]) => enabled).map(([tag]) => tag);
}

/** Tags as the app reads `meta.tags`: the enabled slugs, with absent kept distinct as undefined. */
function questTagNames(value) {
  if (value == null) return undefined;
  return enabledQuestTags(value);
}

// Slugs of a cycling route: `bike` is canonical, `velo` is accepted from manual
// markup. One list for the app's badge and filter (questAudience.isBikeQuest) and
// for the public projection's `touristType` (scripts/lib/questWebProjection.js).
const BIKE_QUEST_TAG_SLUGS = ['bike', 'velo'];

/** Whether the enabled tags mark a cycling route; reads both stored shapes. */
function hasBikeQuestTag(value) {
  return enabledQuestTags(value).some((tag) => BIKE_QUEST_TAG_SLUGS.includes(tag.trim().toLowerCase()));
}

// #3822: a quest inside a castle or museum territory that needs an entry ticket.
// The quest itself stays free; the tag drives the "ticket required" badge, the
// start card offer and the catalog collection (utils/questThemeRegistry.ts).
const TICKET_REQUIRED_QUEST_TAG_SLUGS = ['ticket-required'];

/** Whether the quest needs an entry ticket; reads a slug list and a `{tag: boolean}` map alike. */
function isTicketRequiredQuest(value) {
  return enabledQuestTags(value).some((tag) => TICKET_REQUIRED_QUEST_TAG_SLUGS.includes(tag.trim().toLowerCase()));
}

// An empty tag list is a classification. Missing tags and a pending city
// lookup are not. A positive ticket flag from either source is conclusive.
function resolveQuestAdmission({ tags, cityTags, classificationIncomplete = false, steps }) {
  const ticket = isTicketRequiredQuest(tags) || isTicketRequiredQuest(cityTags);
  if (!ticket) {
    const known = !classificationIncomplete && [tags, cityTags].some((value) => value != null && normalizeQuestTags(value) !== null);
    return { ticketRequired: known ? false : undefined, checkHours: false };
  }

  // Match adaptBundle's all-or-nothing role classification in the raw SSR
  // snapshot too. Hours can describe a facade visible from a public street:
  // suggest checking them, never infer an admission rule or a calendar.
  let checkHours = false;
  for (const step of steps) {
    if (step.is_intro || String(step.step_id ?? step.id).trim().toLowerCase() === 'intro') continue;
    const role = step.point_role ?? step.pointRole;
    if (!['required', 'optional', 'final'].includes(role)) return { ticketRequired: true, checkHours: false };
    const hours = step.poi_info?.opening_hours ?? step.poiInfo?.openingHours;
    if (role === 'required' && typeof hours === 'string' && hours.trim()) checkHours = true;
  }
  return { ticketRequired: true, checkHours };
}

module.exports = {
  normalizeQuestTags, questTagNames, enabledQuestTags, BIKE_QUEST_TAG_SLUGS, hasBikeQuestTag,
  TICKET_REQUIRED_QUEST_TAG_SLUGS, isTicketRequiredQuest, resolveQuestAdmission,
};
