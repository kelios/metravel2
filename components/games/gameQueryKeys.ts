/**
 * Ключи React Query раздела игр. Живут в игровом чанке, а не в общем
 * `api/queryKeys.ts`: стартовый бандл главной про игры не знает (#4267).
 * Корень один: реестр `api/blockSensitiveQueries.ts` лежит в стартовом бандле и
 * классифицирует ключи по корню — новый ключ игр не добавляет туда ни строки.
 */
const ROOT = 'games'

export const gameQueryKeys = {
  mediaManifest: () => [ROOT, 'manifest'] as const,
  coloringSheetIndex: (url: string | undefined) => [ROOT, 'coloring-index', url] as const,
  routeTasks: (url: string, editionId: string, travelId: number) => [ROOT, 'route-tasks', url, editionId, travelId] as const,
  /** Каталог занятий из API; язык — часть ключа: ответ зависит от `lang`. */
  activities: (lang: string) => [ROOT, 'activities', lang] as const,
  activity: (slug: string, lang: string) => [ROOT, 'activity', slug, lang] as const,
  activitiesFor: (contextType: string, contextId: string, lang: string, universal: boolean) =>
    [ROOT, 'for', contextType, contextId, lang, universal] as const,
  /** Содержание занятия: редакция в ключе, новая редакция не читает кэш прежней. */
  payload: (kind: string, id: string, edition: string, lang: string) => [ROOT, 'payload', kind, id, edition, lang] as const,
}
