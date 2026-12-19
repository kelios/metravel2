import { Platform } from 'react-native'

type BuildLoginHrefParams = {
  redirect?: string | null
  intent?: string | null
  fallbackRedirect?: string
  /**
   * #2898: что именно гость пытался сделать — название маршрута/статьи для
   * заголовка экрана («Сохраните «Гродно за 1 день» в план»). Только текст для
   * показа, в логику не идёт; чистится `sanitizeAuthSubject`.
   */
  subject?: string | null
}

const AUTH_SUBJECT_MAX_LENGTH = 80

/** Текст заголовка из query: без кавычек-ёлочек и переводов строк, не длиннее 80 символов. */
export const sanitizeAuthSubject = (value: unknown): string | undefined => {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string') return undefined
  const cleaned = raw.replace(/[«»"\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return undefined
  return cleaned.length > AUTH_SUBJECT_MAX_LENGTH
    ? `${cleaned.slice(0, AUTH_SUBJECT_MAX_LENGTH - 1).trimEnd()}…`
    : cleaned
}

/**
 * #2898: намерения-действия гостя («в план», «в избранное», «рассказать о
 * поездке», «книга»…). Для них по умолчанию открывается регистрация, а не
 * «С возвращением»: человек ещё не знает, что у него будет аккаунт. Вход —
 * только если на этом устройстве уже входили (`hasSignedInBefore`).
 * Страничные намерения (`profile`, `favorites`, `menu`, `settings`…) ведут на
 * вход как раньше.
 */
export const REGISTER_FIRST_INTENTS: ReadonlySet<string> = new Set([
  'calendar',
  'favorite',
  'offline',
  'share-trip',
  'create-travel',
  'add-place',
  'create-book',
  'build-pdf',
  'plan-trip',
  'save-point',
  'subscribe',
  'author',
])

const SIGNED_IN_BEFORE_KEY = 'metravel:has-signed-in'

/** Локальный признак «на этом устройстве уже входили» (web). Без хранилища — false. */
export const hasSignedInBefore = (): boolean => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(SIGNED_IN_BEFORE_KEY) === '1'
  } catch {
    return false
  }
}

export const markSignedInBefore = (): void => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SIGNED_IN_BEFORE_KEY, '1')
  } catch {
    // Признак — удобство, не контракт: без хранилища гость просто увидит регистрацию.
  }
}

const RAW_WHITESPACE_PATTERN = /\s/
const SCHEME_AFTER_ROOT_PATTERN = /^\/[a-z][a-z\d+.-]*:/i
const PERCENT_ESCAPE_PATTERN = /%[\da-f]{2}/i
const MAX_DECODE_PASSES = 4

const hasControlCharacter = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const charCode = value.charCodeAt(index)
    if (charCode <= 31 || charCode === 127) return true
  }
  return false
}

const isSafeInternalRedirect = (value: string): boolean => {
  if (!value) return false

  let layer = value
  for (let pass = 0; pass <= MAX_DECODE_PASSES; pass += 1) {
    if (
      !layer.startsWith('/') ||
      layer.startsWith('//') ||
      layer.includes('\\') ||
      hasControlCharacter(layer) ||
      SCHEME_AFTER_ROOT_PATTERN.test(layer) ||
      (pass === 0 && RAW_WHITESPACE_PATTERN.test(layer))
    ) {
      return false
    }

    if (!PERCENT_ESCAPE_PATTERN.test(layer)) {
      // A literal percent in the original value is malformed. A percent that
      // appears only after decoding (for example, `%25`) is safe URL data.
      return pass > 0 || !layer.includes('%')
    }

    let decoded: string
    try {
      decoded = decodeURIComponent(layer)
    } catch {
      // A malformed escape in the untrusted raw value is invalid. If a fully
      // valid first decode merely reveals a literal percent sequence in safe
      // internal URL data, there is no additional structural layer to inspect.
      return pass > 0
    }

    if (decoded === layer) return true
    layer = decoded
  }

  // Refuse unusually deep encoding instead of leaving another decoding layer
  // that could reveal a protocol-relative or scheme URL later.
  return false
}

const AUTH_ENTRY_PATHNAMES = new Set(['/login', '/registration'])
const MAX_AUTH_REDIRECT_DEPTH = 5

const isAuthEntryPathname = (pathname: string): boolean => {
  const normalized = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname
  return AUTH_ENTRY_PATHNAMES.has(normalized)
}

const splitSafeInternalUrl = (value: string): { pathname: string; search: string } | null => {
  if (!isSafeInternalRedirect(value)) return null
  const hashIndex = value.indexOf('#')
  const withoutHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value
  const queryIndex = withoutHash.indexOf('?')
  return {
    pathname: queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash,
    search: queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '',
  }
}

type PeeledAuthRedirect = {
  redirect: string
  intent?: string
  subject?: string
}

/**
 * #3623: возврат после входа не должен вести снова на форму входа или
 * регистрации. Повторный «Войти» в шапке записывал текущий адрес формы в
 * `redirect` и заменял намерение на `menu`. Снимаем такие слои. Если их
 * несколько, остаётся внутренний контекст: внешний `menu` — это как раз
 * затирание исходной цели.
 */
const peelNestedAuthRedirect = (
  value: string,
  fallbackRedirect: string = '/',
): PeeledAuthRedirect => {
  const safeFallback = isSafeInternalRedirect(fallbackRedirect) ? fallbackRedirect : '/'
  let current = value
  let intent: string | undefined
  let subject: string | undefined

  for (let depth = 0; depth <= MAX_AUTH_REDIRECT_DEPTH; depth += 1) {
    const parts = splitSafeInternalUrl(current)
    if (!parts) return { redirect: safeFallback, intent, subject }
    if (!isAuthEntryPathname(parts.pathname)) return { redirect: current, intent, subject }

    const params = new URLSearchParams(parts.search)
    const layerIntent = params.get('intent')?.trim()
    if (layerIntent) intent = layerIntent
    const layerSubject = sanitizeAuthSubject(params.get('subject'))
    if (layerSubject) subject = layerSubject

    const nested = params.get('redirect')
    if (!nested) return { redirect: safeFallback, intent, subject }
    current = nested
  }

  return { redirect: safeFallback, intent, subject }
}

export const normalizeInternalAuthRedirect = (
  value: unknown,
  fallbackRedirect: string = '/',
): string => {
  const safeFallback = isSafeInternalRedirect(fallbackRedirect) ? fallbackRedirect : '/'
  if (typeof value !== 'string' || !isSafeInternalRedirect(value)) return safeFallback
  return peelNestedAuthRedirect(value, safeFallback).redirect
}

/**
 * Куда уйти со входа или регистрации, не входя в аккаунт.
 * Только безопасный внутренний адрес, и не сама форма входа.
 */
export const resolveAuthCancelHref = (redirect: unknown): string | null => {
  if (typeof redirect !== 'string' || !isSafeInternalRedirect(redirect)) return null
  const peeled = peelNestedAuthRedirect(redirect, '/')
  const destination = splitSafeInternalUrl(peeled.redirect)
  if (!destination || isAuthEntryPathname(destination.pathname)) return null
  const original = splitSafeInternalUrl(redirect)
  if (original && isAuthEntryPathname(original.pathname) && peeled.redirect === '/') return null
  return peeled.redirect
}

export const resolvePostAuthPath = ({
  redirect,
  intent,
  fallbackRedirect = '/',
}: BuildLoginHrefParams = {}): string => {
  const peeled = typeof redirect === 'string'
    ? peelNestedAuthRedirect(redirect, fallbackRedirect)
    : {
        redirect: normalizeInternalAuthRedirect(redirect, fallbackRedirect),
        intent: undefined,
        subject: undefined,
      }
  const explicitIntent = typeof intent === 'string' ? intent.trim() : ''
  const effectiveIntent = explicitIntent && explicitIntent !== 'menu'
    ? explicitIntent
    : (peeled.intent ?? (explicitIntent || undefined))
  if (effectiveIntent === 'create-book') return '/travel/new'
  if (effectiveIntent === 'build-pdf') return '/export'
  return peeled.redirect
}

const readWebLocationPath = (fallbackRedirect: string = '/'): string => {
  const safeFallback = isSafeInternalRedirect(fallbackRedirect) ? fallbackRedirect : '/'
  if (Platform.OS !== 'web' || typeof window === 'undefined') return safeFallback

  try {
    const { pathname, search, hash } = window.location
    const combined = `${pathname || ''}${search || ''}${hash || ''}`
    return isSafeInternalRedirect(combined) ? combined : safeFallback
  } catch {
    return safeFallback
  }
}

export const getWebRedirectPath = (fallbackRedirect: string = '/') => {
  const safeFallback = normalizeInternalAuthRedirect(null, fallbackRedirect)
  return normalizeInternalAuthRedirect(readWebLocationPath(safeFallback), safeFallback)
}

const buildAuthQuery = ({
  redirect,
  intent,
  fallbackRedirect = '/',
  subject,
}: BuildLoginHrefParams) => {
  const resolvedRedirect =
    redirect && redirect.length > 0
      ? normalizeInternalAuthRedirect(redirect, fallbackRedirect)
      : getWebRedirectPath(fallbackRedirect)

  const params = new URLSearchParams()
  params.set('redirect', resolvedRedirect)
  if (intent) params.set('intent', String(intent))
  const safeSubject = sanitizeAuthSubject(subject)
  if (safeSubject) params.set('subject', safeSubject)
  return params.toString()
}

export const isArticleSaveAuthChoice = (intent: unknown, redirect: unknown): boolean => {
  if (intent !== 'favorite' && intent !== 'calendar') return false
  if (typeof redirect !== 'string') return false
  const parts = splitSafeInternalUrl(redirect)
  return Boolean(parts && /^\/(?:[a-z]{2}\/)?travels\/[^/]+\/?$/.test(parts.pathname))
}

export const buildArticleSaveAuthChoiceHref = (params: BuildLoginHrefParams = {}): string | null => {
  if (Platform.OS !== 'web') return null
  const query = buildAuthQuery(params)
  const redirect = new URLSearchParams(query).get('redirect')
  return isArticleSaveAuthChoice(params.intent, redirect) ? `/login?${query}&choose=1` : null
}

const hrefForIntent = (
  query: string,
  intent: string | null | undefined,
  explicitLogin: boolean,
) => {
  const registerFirst = !explicitLogin
    && Boolean(intent && REGISTER_FIRST_INTENTS.has(String(intent)))
    && !hasSignedInBefore()
  return `${registerFirst ? '/registration' : '/login'}?${query}`
}

export const buildRegistrationHref = (params: BuildLoginHrefParams = {}) =>
  `/registration?${buildAuthQuery(params)}`

/** Явный переход на вход (ссылка «Уже есть аккаунт? Войти»): без перенаправления на регистрацию. */
export const buildExplicitLoginHref = (params: BuildLoginHrefParams = {}) =>
  `/login?${buildAuthQuery(params)}`

/**
 * Expo Router local params decode percent escapes after URL parsing. On the
 * visible web auth page read redirect once, keeping a nested returnTo intact.
 * Native, SSR and an inactive auth screen keep the router's own value.
 */
export const readAuthEntryRedirect = (
  pathname: '/login' | '/registration',
  routerRedirect?: string,
): string | undefined => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return routerRedirect
  const path = window.location.pathname
  if (path !== pathname && path !== `${pathname}/`) return routerRedirect
  return new URLSearchParams(window.location.search).get('redirect') ?? undefined
}

const currentLocationIsAuthEntry = (): boolean => {
  const parts = splitSafeInternalUrl(readWebLocationPath('/'))
  return Boolean(parts && isAuthEntryPathname(parts.pathname))
}

/**
 * «Войти» в шапке. С обычной страницы открывает вход с возвратом на неё.
 * С формы входа или регистрации не вкладывает эту форму в адрес возврата и
 * не заменяет уже выбранные цель и место.
 */
export const buildHeaderLoginHref = (): string => {
  const current = readWebLocationPath('/')
  const parts = splitSafeInternalUrl(current)
  if (!parts || !isAuthEntryPathname(parts.pathname)) {
    return hrefForIntent(buildAuthQuery({ intent: 'menu' }), 'menu', false)
  }

  const preserved = peelNestedAuthRedirect(current)
  return buildExplicitLoginHref({
    redirect: preserved.redirect,
    intent: preserved.intent ?? 'menu',
    subject: preserved.subject,
  })
}

/**
 * Вход для гостя. Для намерения-действия (`REGISTER_FIRST_INTENTS`) на
 * устройстве, где ещё не входили, ведёт на регистрацию (#2898): у той же формы
 * есть «Уже есть аккаунт? Войти» с теми же `redirect`/`intent`.
 * Общий «Войти» шапки (`intent: menu` без своего адреса) на форме входа
 * сохраняет исходный контекст, а не вкладывает форму в возврат.
 */
export const buildLoginHref = (params: BuildLoginHrefParams = {}) => {
  if (!params.redirect && params.intent === 'menu' && currentLocationIsAuthEntry()) {
    return buildHeaderLoginHref()
  }
  return buildArticleSaveAuthChoiceHref(params) ?? hrefForIntent(buildAuthQuery(params), params.intent, false)
}
