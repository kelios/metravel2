import {
  buildExplicitLoginHref,
  buildHeaderLoginHref,
  hasSignedInBefore,
  markSignedInBefore,
  sanitizeAuthSubject,
  buildLoginHref,
  buildRegistrationHref,
  normalizeInternalAuthRedirect,
  resolveAuthCancelHref,
  resolvePostAuthPath,
  readAuthEntryRedirect,
} from '@/utils/authNavigation'

describe('authNavigation redirect security', () => {
  it.each([
    '//attacker.example/path',
    '/%2f%2fattacker.example/path',
    '/%252f%252fattacker.example/path',
    '/%25252f%25252fattacker.example/path',
    '\\\\attacker.example\\path',
    '/%5c%5cattacker.example/path',
    '/%255c%255cattacker.example/path',
    'https://attacker.example/path',
    '/https://attacker.example/path',
    '/h%74tps%3a%2f%2fattacker.example/path',
    '/javascript:alert(1)',
    '/jav%61script%3aalert(1)',
    '/data:text/html,test',
    ' /profile',
    '/profile ',
    '/profile\nnext',
    '/profile%0anext',
    '/profile%250anext',
    '/profile%zz',
  ])('rejects unsafe redirect %p', (redirect) => {
    expect(normalizeInternalAuthRedirect(redirect)).toBe('/')
  })

  it('preserves valid internal paths with query and fragment data', () => {
    expect(normalizeInternalAuthRedirect('/travel/42?tab=map&q=hello%20world#point-1')).toBe(
      '/travel/42?tab=map&q=hello%20world#point-1',
    )
    expect(normalizeInternalAuthRedirect('/search?q=100%25')).toBe('/search?q=100%25')
  })

  it('uses only a validated fallback', () => {
    expect(normalizeInternalAuthRedirect('//attacker.example', '/profile')).toBe('/profile')
    expect(normalizeInternalAuthRedirect('//attacker.example', '//fallback.example')).toBe('/')
    expect(resolvePostAuthPath({ fallbackRedirect: '//fallback.example' })).toBe('/')
  })

  it('resolves the shared login and registration post-auth destination safely', () => {
    expect(resolvePostAuthPath({ redirect: '/favorites?tab=travels#saved' })).toBe(
      '/favorites?tab=travels#saved',
    )
    expect(resolvePostAuthPath({ redirect: '//attacker.example' })).toBe('/')
    expect(resolvePostAuthPath({ redirect: '/%252f%252fattacker.example' })).toBe('/')
    expect(resolvePostAuthPath({ redirect: '//attacker.example', intent: 'create-book' })).toBe(
      '/travel/new',
    )
    expect(resolvePostAuthPath({ redirect: '//attacker.example', intent: 'build-pdf' })).toBe('/export')
  })

  it('sanitizes redirects embedded in login and registration hrefs', () => {
    expect(buildLoginHref({ redirect: '//attacker.example', intent: 'profile' })).toBe(
      '/login?redirect=%2F&intent=profile',
    )
    expect(buildRegistrationHref({ redirect: '/%252f%252fattacker.example' })).toBe(
      '/registration?redirect=%2F',
    )
    expect(buildRegistrationHref({ redirect: '/article/test?draft=1#comments' })).toBe(
      '/registration?redirect=%2Farticle%2Ftest%3Fdraft%3D1%23comments',
    )
  })
})

describe('authNavigation intent entry (#2898)', () => {
  const { Platform } = require('react-native')
  const originalOS = Platform.OS

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
    window.localStorage.clear()
  })
  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS })
  })

  it('shows an article save auth choice on a device that never signed in, with the item title', () => {
    expect(buildLoginHref({ redirect: '/travels/grodno', intent: 'calendar', subject: '  «Гродно\nза 1 день»  ' })).toBe(
      '/login?redirect=%2Ftravels%2Fgrodno&intent=calendar&subject=%D0%93%D1%80%D0%BE%D0%B4%D0%BD%D0%BE+%D0%B7%D0%B0+1+%D0%B4%D0%B5%D0%BD%D1%8C&choose=1',
    )
  })

  it('keeps page-level sign-in, and shows article choice even on returning devices', () => {
    expect(buildLoginHref({ redirect: '/profile', intent: 'profile' })).toBe('/login?redirect=%2Fprofile&intent=profile')
    markSignedInBefore()
    expect(hasSignedInBefore()).toBe(true)
    expect(buildLoginHref({ redirect: '/pl/travels/wieliczka?from=search#map', intent: 'favorite' })).toBe(
      '/login?redirect=%2Fpl%2Ftravels%2Fwieliczka%3Ffrom%3Dsearch%23map&intent=favorite&choose=1',
    )
    expect(buildLoginHref({ redirect: '/calendar', intent: 'calendar' })).toBe('/login?redirect=%2Fcalendar&intent=calendar')
    expect(buildLoginHref({ redirect: '/travels/grodno', intent: 'calendar' })).toBe(
      '/login?redirect=%2Ftravels%2Fgrodno&intent=calendar&choose=1',
    )
  })

  it('never bounces the explicit «Sign in» link back to registration', () => {
    expect(buildExplicitLoginHref({ redirect: '/travels/grodno', intent: 'favorite' })).toBe(
      '/login?redirect=%2Ftravels%2Fgrodno&intent=favorite',
    )
  })

  it('sanitizes the subject: no quotes or line breaks, at most 80 characters', () => {
    expect(sanitizeAuthSubject(['  "Минск"  ', 'x'])).toBe('Минск')
    expect(sanitizeAuthSubject('   ')).toBeUndefined()
    expect(sanitizeAuthSubject(42)).toBeUndefined()
    const long = sanitizeAuthSubject('а'.repeat(200))
    expect(long).toHaveLength(80)
    expect(long?.endsWith('…')).toBe(true)
  })
})

describe('authNavigation header login does not nest auth pages (#3623)', () => {
  const place = '/travel/new?place_request_id=c8df6a13-bd0c-4cda-a4bc-7d065ead040b&contribution_source=places'
  const { Platform } = require('react-native')
  const originalOS = Platform.OS
  let originalUrl = '/'

  const authParams = (href: string) => {
    const url = new URL(href, 'https://metravel.by')
    return {
      pathname: url.pathname,
      redirect: url.searchParams.get('redirect'),
      intent: url.searchParams.get('intent'),
      subject: url.searchParams.get('subject'),
    }
  }

  beforeEach(() => {
    originalUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.localStorage.clear()
  })

  afterEach(() => {
    window.history.pushState({}, '', originalUrl || '/')
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
  })

  it('keeps create-travel and the selected place across repeated header clicks', () => {
    const original = `/login?${new URLSearchParams({ redirect: place, intent: 'create-travel' })}`
    window.history.pushState({}, '', original)

    const first = buildHeaderLoginHref()
    expect(authParams(first)).toEqual({
      pathname: '/login',
      redirect: place,
      intent: 'create-travel',
      subject: null,
    })
    expect(first).not.toContain('%2Flogin')

    window.history.pushState({}, '', first)
    expect(buildHeaderLoginHref()).toBe(first)
    expect(buildLoginHref({ intent: 'menu' })).toBe(first)
    expect(resolvePostAuthPath({ redirect: place, intent: 'create-travel' })).toBe(place)
  })

  it('recovers the original context from an already nested login address', () => {
    const original = `/login?${new URLSearchParams({ redirect: place, intent: 'create-travel' })}`
    const nested = `/login?${new URLSearchParams({ redirect: original, intent: 'menu' })}`
    const twice = `/login?${new URLSearchParams({ redirect: nested, intent: 'menu' })}`
    window.history.pushState({}, '', twice)

    expect(authParams(buildHeaderLoginHref())).toEqual({
      pathname: '/login',
      redirect: place,
      intent: 'create-travel',
      subject: null,
    })
    expect(resolvePostAuthPath({
      redirect: new URL(twice, 'https://metravel.by').searchParams.get('redirect'),
      intent: 'menu',
    })).toBe(place)
    expect(twice.length).toBeGreaterThan(original.length)
  })

  it('keeps the same context when the header is pressed on registration', () => {
    const registration = `/registration?${new URLSearchParams({
      redirect: place,
      intent: 'create-travel',
      subject: 'Жиличи',
    })}`
    window.history.pushState({}, '', registration)

    const login = buildHeaderLoginHref()
    expect(authParams(login)).toEqual({
      pathname: '/login',
      redirect: place,
      intent: 'create-travel',
      subject: 'Жиличи',
    })

    window.history.pushState({}, '', login)
    expect(buildHeaderLoginHref()).toBe(login)
  })

  it('still opens a plain page as a menu login and refuses an unsafe nested redirect', () => {
    window.history.pushState({}, '', '/search?q=1')
    expect(buildHeaderLoginHref()).toBe('/login?redirect=%2Fsearch%3Fq%3D1&intent=menu')

    window.history.pushState({}, '', '/login?redirect=%2Fsearch%3Fq%3D1&intent=menu')
    expect(buildHeaderLoginHref()).toBe('/login?redirect=%2Fsearch%3Fq%3D1&intent=menu')

    expect(resolvePostAuthPath({
      redirect: '/login?redirect=//evil.example',
      intent: 'menu',
    })).toBe('/')
    expect(resolvePostAuthPath({
      redirect: '/login?redirect=%2Fexport&intent=build-pdf',
      intent: 'menu',
    })).toBe('/export')
    expect(normalizeInternalAuthRedirect('/travels/login-tips?q=1')).toBe('/travels/login-tips?q=1')
  })

  it('cancels back to the article and refuses a login page without a route (#4158)', () => {
    const article = '/travels/solianaia-shakhta-velichka-podzemnaia-chasovnia-i-poezdka-iz-krakova?returnTo=%2Fsearch%3Fsearch%3DWieliczka'
    expect(resolveAuthCancelHref(article)).toBe(article)
    expect(resolveAuthCancelHref(`/registration?redirect=${encodeURIComponent(article)}&intent=favorite`)).toBe(article)
    expect(resolveAuthCancelHref(undefined)).toBeNull()
    expect(resolveAuthCancelHref('/login')).toBeNull()
    expect(resolveAuthCancelHref('/login?intent=create-travel')).toBeNull()
    expect(resolveAuthCancelHref('//evil.example')).toBeNull()
    expect(resolveAuthCancelHref('/login?redirect=//evil.example')).toBeNull()
  })
})


describe('auth navigation preserves nested catalog filters (#3664)', () => {
  const { Platform } = require('react-native')
  let previousPath: string
  let previousPlatform: PropertyDescriptor | undefined

  beforeEach(() => {
    previousPath = window.location.pathname + window.location.search + window.location.hash
    previousPlatform = Object.getOwnPropertyDescriptor(Platform, 'OS')
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  })

  afterEach(() => {
    window.history.replaceState({}, '', previousPath)
    if (previousPlatform) Object.defineProperty(Platform, 'OS', previousPlatform)
  })

  it('retains the city, coordinates, search and fragment through both auth forms', () => {
    const listing = '/search?' + new URLSearchParams({
      search: 'Закопане', from: 'Kraków', from_lat: '50.06470', from_lng: '19.94500',
    })
    const article = '/travels/zakopane?returnTo=' + encodeURIComponent(listing) + '#map'
    const auth = { intent: 'favorite', subject: 'Что посмотреть вокруг Закопане' }
    const registration = buildRegistrationHref({ ...auth, redirect: article })
    window.history.replaceState({}, '', registration)
    // Expo Router's additional decoding would expose the nested query separators.
    const decodedRouterParam = decodeURIComponent(article)
    expect(new URL(decodedRouterParam, 'https://metravel.by').searchParams.get('returnTo')).not.toBe(listing)
    const login = buildExplicitLoginHref({ ...auth, redirect: readAuthEntryRedirect('/registration', decodedRouterParam) })
    window.history.replaceState({}, '', login)
    const loginReturn = readAuthEntryRedirect('/login', decodedRouterParam)
    expect(loginReturn).toBe(article)
    expect(new URL(resolvePostAuthPath({ ...auth, redirect: loginReturn }), 'https://metravel.by').searchParams.get('returnTo')).toBe(listing)
    expect(buildRegistrationHref({ ...auth, redirect: loginReturn })).toBe(registration)
  })

  it('does not read the URL of a different screen or override the native route value', () => {
    window.history.replaceState({}, '', '/login?redirect=%2Fplaces')
    expect(readAuthEntryRedirect('/registration', '/search')).toBe('/search')
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
    expect(readAuthEntryRedirect('/login', '/search')).toBe('/search')
  })
})
