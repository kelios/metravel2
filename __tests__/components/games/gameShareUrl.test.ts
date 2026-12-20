import { gameShareChannel, gameShareUrl } from '@/components/games/useGameResultShare'

// #4392: ссылка «Поделиться результатом» на сайте не помечается как приложение (`utm_source=native`).
// URL строится настоящим путём (`buildCanonicalUrl` + `appendQueryParam` + `getShareUtmMedium`).
describe('share link of a game result (#4392)', () => {
  const activity = { id: 'quiz-belarus' }
  const params = (url: string) => Object.fromEntries(new URL(url).searchParams)

  it('marks a site share as `share` with the referral medium, like a quest result', () => {
    const url = gameShareUrl(activity, gameShareChannel('web'))
    expect(url.startsWith('https://metravel.by/games/quiz-belarus?')).toBe(true)
    expect(params(url)).toEqual({ utm_source: 'share', utm_medium: 'referral', utm_campaign: 'game_quiz-belarus' })
    expect(url).not.toContain('utm_source=native')
  })

  it.each(['ios', 'android'])('keeps `native` for the system share sheet of the %s app', (os) => {
    expect(params(gameShareUrl(activity, gameShareChannel(os)))).toEqual({
      utm_source: 'native', utm_medium: 'referral', utm_campaign: 'game_quiz-belarus',
    })
  })

  it('takes the channel from the running platform by default', () => {
    // Jest-окружение проекта — react-native (не web): канал приложения.
    expect(params(gameShareUrl(activity)).utm_source).toBe(gameShareChannel())
  })
})
