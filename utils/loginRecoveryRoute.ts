import { getFirstSearchParamValue } from '@/utils/navigationReturnPath'

/** Query on the existing `/login` screen. Not an auth API field. */
export const LOGIN_RECOVERY_MODE = 'recover'

const PRESERVED_LOGIN_QUERY_KEYS = ['redirect', 'intent', 'subject', 'choose'] as const

export function isLoginRecoveryMode(value: unknown): boolean {
  return getFirstSearchParamValue(value) === LOGIN_RECOVERY_MODE
}

/**
 * Breadcrumb and other decoded router params. `URLSearchParams` encodes once;
 * do not pass a value that was decoded a second time.
 */
export function loginScreenHref(
  params: { redirect?: unknown; intent?: unknown; subject?: unknown; choose?: unknown },
  recovery: boolean,
): string {
  const search = new URLSearchParams()
  for (const key of PRESERVED_LOGIN_QUERY_KEYS) {
    const value = getFirstSearchParamValue(params[key]).trim()
    if (value) search.set(key, value)
  }
  if (recovery) search.set('mode', LOGIN_RECOVERY_MODE)
  const query = search.toString()
  return query ? `/login?${query}` : '/login'
}

/**
 * Expo can decode nested escapes before the breadcrumb model sees them.
 * Read the actual browser query once; preserve only recognized entry parameters.
 */
export function loginRecoveryBreadcrumbHref(currentSearch: string, recovery: boolean): string | null {
  const search = new URLSearchParams(currentSearch)
  if (!isLoginRecoveryMode(search.get('mode'))) return null
  return loginScreenHref(Object.fromEntries(PRESERVED_LOGIN_QUERY_KEYS.map((key) => [key, search.get(key)])), recovery)
}

/**
 * Copy the live query (`window.location.search`) so a nested `redirect`
 * keeps the encoding `readAuthEntryRedirect` relies on.
 */
export function loginHrefWithRecoveryMode(currentSearch: string, recovery: boolean): string {
  const raw = currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch
  const search = new URLSearchParams(raw)
  if (recovery) search.set('mode', LOGIN_RECOVERY_MODE)
  else search.delete('mode')
  const query = search.toString()
  return query ? `/login?${query}` : '/login'
}
