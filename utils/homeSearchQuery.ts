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

/** Адрес выдачи по запросу; пустой запрос адреса не даёт (#4374: поле на 404). */
export function buildSearchQueryHref(rawQuery: string): string | null {
  const query = rawQuery.trim()
  return query ? `/search?search=${encodeURIComponent(query)}` : null
}

/** Запоминает отправленный с героя запрос и возвращает адрес выдачи. */
export function rememberHomeHeroSearch(rawQuery: string): string {
  writeHomeSearchQuery(rawQuery)
  return buildSearchQueryHref(rawQuery) ?? '/search'
}
