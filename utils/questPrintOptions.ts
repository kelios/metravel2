/** Explicit printable-quest variants. Values are allowlisted, not interpolated into markup. */
export const QUEST_PRINT_AUDIENCES = ['combined', 'player', 'host'] as const;
export type QuestPrintAudience = typeof QUEST_PRINT_AUDIENCES[number];
export const QUEST_PRINT_NAVIGATORS = ['all', 'google', 'yandex', 'organic', 'none'] as const;
export type QuestPrintNavigation = typeof QUEST_PRINT_NAVIGATORS[number];
export const QUEST_PRINT_TEXT_SIZES = ['standard', 'large'] as const;
export type QuestPrintTextSize = typeof QUEST_PRINT_TEXT_SIZES[number];
export type QuestPrintFormat = { audience: QuestPrintAudience; navigation?: QuestPrintNavigation; textSize?: QuestPrintTextSize };
export const DEFAULT_QUEST_PRINT_FORMAT: QuestPrintFormat = { audience: 'combined', navigation: 'all', textSize: 'standard' };
export const QUEST_PRINT_AUDIENCE_PARAM = 'printAudience';
export const QUEST_PRINT_NAVIGATION_PARAM = 'printNavigation';
export const QUEST_PRINT_TEXT_PARAM = 'printText';
export function parseQuestPrintFormat(audience: unknown, navigation?: unknown, textSize?: unknown): QuestPrintFormat {
  const raw = Array.isArray(audience) ? audience[0] : audience;
  const nav = Array.isArray(navigation) ? navigation[0] : navigation;
  const allowedNav = QUEST_PRINT_NAVIGATORS.find(value => value === nav) ?? 'all';
  const text = Array.isArray(textSize) ? textSize[0] : textSize;
  return { audience: raw === undefined || raw === 'combined' ? 'combined' : raw === 'host' ? 'host' : 'player', navigation: allowedNav, textSize: text === 'large' ? 'large' : 'standard' };
}

/** A browser preview may regenerate only its own canonical public quest, not
 * arbitrary URLs, arbitrary query values, or any private/export answer payload. */
export function getQuestPrintRegenerationUrl(questUrl?: string): string | null {
  try {
    const url = new URL(questUrl ?? '');
    if (url.origin !== 'https://metravel.by' || url.username || url.password || url.search || url.hash ||
      !/^\/(?:be\/|uk\/|pl\/|en\/)?quests\/[1-9]\d*\/[a-z0-9][a-z0-9_-]{0,159}$/.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}
