import { i18n, translate } from '@/i18n'
import { buildGameResultShareCopy, gameShareChannel, gameShareUrl } from '@/components/games/useGameResultShare'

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

describe('reveal difficulty result presentation #4780', () => {
  afterEach(async () => { await i18n.changeLanguage('ru') })
  it.each([
    ['ru','Обычный уровень','Лёгкий уровень'],
    ['be','Звычайны ўзровень','Лёгкі ўзровень'],
    ['uk','Звичайний рівень','Легкий рівень'],
    ['pl','Poziom standardowy','Poziom łatwy'],
    ['en','Standard difficulty','Easy difficulty'],
  ] as const)('includes only the actual reveal difficulty in title, card stat, and share text (%s)', async (locale, normal, easy) => {
    await i18n.changeLanguage(locale)
    const base = { score: 1, total: 3, kind: 'mini-game' as const }
    for (const [mode, label] of [['normal',normal],['easy',easy]] as const) {
      const copy = buildGameResultShareCopy('Fixture', { ...base, revealDifficulty: mode })
      expect(copy.title).toBe('Fixture · ' + label)
      expect(copy.label).toBe(translate('gamesStatic:miniShare') + ' · ' + label)
      expect(copy.text).toBe(translate('gamesStatic:shareText', {title:copy.title,value:'1/3'}))
      expect(copy.value).toBe('1/3')
    }
    const regular = buildGameResultShareCopy('Fixture', base)
    expect(regular).toEqual({title:'Fixture',value:'1/3',label:translate('gamesStatic:miniShare'),text:translate('gamesStatic:shareText',{title:'Fixture',value:'1/3'})})
    for (const kind of ['quiz','deck'] as const) {
      const copy = buildGameResultShareCopy('Fixture', { kind, score: 1, total: 3 })
      expect(copy.title).toBe('Fixture')
      expect(copy.label).toBe(translate(kind==='quiz'?'gamesStatic:shareQuizLabel':'gamesStatic:shareDeckLabel'))
      expect(copy.text).toBe(regular.text)
    }
  })
})
