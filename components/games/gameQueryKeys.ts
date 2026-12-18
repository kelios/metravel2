/**
 * Ключи React Query раздела игр. Живут в игровом чанке, а не в общем
 * `api/queryKeys.ts`: стартовый бандл главной про игры не знает (#4267).
 */
export const gameQueryKeys = {
  mediaManifest: () => ['games-media-manifest'] as const,
  coloringSheetIndex: (url: string | undefined) => ['coloring-sheet-index', url] as const,
  routeTasks: (url: string, editionId: string, travelId: number) => ['route-tasks', url, editionId, travelId] as const,
  /** Каталог занятий из API; язык — часть ключа: ответ зависит от `lang`. */
  activities: (lang: string) => ['game-activities', lang] as const,
  activity: (slug: string, lang: string) => ['game-activity', slug, lang] as const,
  activitiesFor: (contextType: string, contextId: string, lang: string, universal: boolean) =>
    ['game-activities-for', contextType, contextId, lang, universal] as const,
  /** Содержание занятия: редакция в ключе, новая редакция не читает кэш прежней. */
  payload: (kind: string, id: string, edition: string, lang: string) => ['game-payload', kind, id, edition, lang] as const,
}
