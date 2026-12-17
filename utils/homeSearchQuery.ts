import { Platform } from 'react-native'

/** Последний запрос, отправленный с героя главной. Только эта вкладка (#4162). */
const HOME_SEARCH_QUERY_KEY = 'metravel.homeSearchQuery.v1'

function canUseSessionStorage(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined'
}

export function readHomeSearchQuery(): string {
  if (!canUseSessionStorage()) return ''
  try {
    const value = window.sessionStorage.getItem(HOME_SEARCH_QUERY_KEY)
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

export function writeHomeSearchQuery(query: string): void {
  if (!canUseSessionStorage()) return
  try {
    const trimmed = query.trim()
    if (!trimmed) window.sessionStorage.removeItem(HOME_SEARCH_QUERY_KEY)
    else window.sessionStorage.setItem(HOME_SEARCH_QUERY_KEY, trimmed)
  } catch {
    // Приватный режим: поле просто не восстановится после возврата.
  }
}

/** Запоминает отправленный с героя запрос и возвращает адрес выдачи. */
export function rememberHomeHeroSearch(rawQuery: string): string {
  const query = rawQuery.trim()
  writeHomeSearchQuery(query)
  return query ? `/search?search=${encodeURIComponent(query)}` : '/search'
}
