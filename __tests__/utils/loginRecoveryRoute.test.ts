import {
  isLoginRecoveryMode,
  loginHrefWithRecoveryMode,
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

  it('builds a breadcrumb href from decoded auth params', () => {
    expect(loginScreenHref({ redirect: '/map', intent: 'favorite', subject: 'Минск' }, true)).toBe(
      '/login?redirect=%2Fmap&intent=favorite&subject=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA&mode=recover',
    )
    expect(loginScreenHref({ redirect: ['/map'] }, false)).toBe('/login?redirect=%2Fmap')
    expect(loginScreenHref({ redirect: '/map', choose: '1' }, false)).toBe('/login?redirect=%2Fmap&choose=1')
    expect(loginScreenHref({}, false)).toBe('/login')
  })
})
