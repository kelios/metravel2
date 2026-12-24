import { Platform } from 'react-native'
import { getCsrfHeader, mayHaveWebSession } from '@/utils/csrf'

describe('mayHaveWebSession', () => {
  const originalOS = Platform.OS
  const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value })
  const cookies = jest.spyOn(document, 'cookie', 'get')

  beforeEach(() => setOS('web'))
  afterAll(() => { cookies.mockRestore(); setOS(originalOS) })

  it.each([
    ['', false],
    ['csrftoken=', false],
    ['xcsrftoken=abc', false],
    ['theme=dark; csrftoken=abc', true],
    ['csrftoken=%E0%A4%A', true],
  ])('reads %j as %s', (value, expected) => {
    cookies.mockReturnValue(value)
    expect(mayHaveWebSession()).toBe(expected)
  })

  it('assumes a session when cookies cannot be read or the platform is native', () => {
    cookies.mockImplementation(() => { throw new Error('blocked') })
    expect(mayHaveWebSession()).toBe(true)
    cookies.mockReturnValue('')
    setOS('ios')
    expect(mayHaveWebSession()).toBe(true)
  })

  it('keeps sending the token with unsafe requests', () => {
    cookies.mockReturnValue('csrftoken=a%20b')
    expect(getCsrfHeader()).toEqual({ 'X-CSRFToken': 'a b' })
  })
})
