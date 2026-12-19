import {
  isLoginRecoveryMode,
  loginHrefWithRecoveryMode,
  loginRecoveryBreadcrumbHref,
  loginScreenHref,
} from '@/utils/loginRecoveryRoute'

describe('loginRecoveryRoute', () => {
  it('recognises only the recover mode, including a repeated query value', () => {
    expect(isLoginRecoveryMode('recover')).toBe(true)
    expect(isLoginRecoveryMode(['recover', 'other'])).toBe(true)
    expect(isLoginRecoveryMode('reset')).toBe(false)
    expect(isLoginRecoveryMode(undefined)).toBe(false)
    expect(isLoginRecoveryMode('')).toBe(false)
  })

  it('adds and removes mode without rewriting a nested redirect', () => {
    const nested = '?redirect=%2Ftravels%2F1%3FreturnTo%3D%252Fsearch&intent=favorite'
    expect(loginHrefWithRecoveryMode(nested, true)).toBe(
      '/login?redirect=%2Ftravels%2F1%3FreturnTo%3D%252Fsearch&intent=favorite&mode=recover',
    )
    expect(loginHrefWithRecoveryMode(`${nested}&mode=recover`, false)).toBe(
      '/login?redirect=%2Ftravels%2F1%3FreturnTo%3D%252Fsearch&intent=favorite',
    )
    expect(loginHrefWithRecoveryMode('?mode=recover', false)).toBe('/login')
    expect(loginHrefWithRecoveryMode('', true)).toBe('/login?mode=recover')
  })

  it('uses the raw recovery URL before Expo can decode nested redirect a second time', () => {
    const raw = '?choose=1&mode=recover&intent=favorite&redirect=%2Ftravels%2Fexample%3FreturnTo%3D%252Fsearch&subject=A+B&tracking=ignored'
    const login = loginRecoveryBreadcrumbHref(raw, false)
    const recovery = loginRecoveryBreadcrumbHref(raw, true)
    expect(login).toBe('/login?redirect=%2Ftravels%2Fexample%3FreturnTo%3D%252Fsearch&intent=favorite&subject=A+B&choose=1')
    expect(recovery).toBe(login + '&mode=recover')
    expect(loginRecoveryBreadcrumbHref('?redirect=%2Fmap&mode=reset', false)).toBeNull()
  })

  it('builds a breadcrumb href from decoded auth params', () => {
    expect(loginScreenHref({ redirect: '/map', intent: 'favorite', subject: 'Минск' }, true)).toBe(
      '/login?redirect=%2Fmap&intent=favorite&subject=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA&mode=recover',
    )
    expect(loginScreenHref({ redirect: ['/map'] }, false)).toBe('/login?redirect=%2Fmap')
    expect(loginScreenHref({ redirect: '/map', choose: '1' }, false)).toBe('/login?redirect=%2Fmap&choose=1')
    expect(loginScreenHref({}, false)).toBe('/login')
  })
})
