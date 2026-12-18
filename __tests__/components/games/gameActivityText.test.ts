import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { gameActivityConditions, gameActivityRules, gameActivityTitle } from '@/components/games/gameActivityText'
import { i18n, translate } from '@/i18n'

const [belarus, kids, adults] = manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [{ id: 'belarus', dataUrl: '/belarus.json', meta: {} }],
  decks: [
    { id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} },
    { id: 'adults', dataUrl: '/adults.json', pdfUrl: '/adults.pdf', meta: {} },
  ],
  routeTasks: [],
  collections: [],
})
const game = (patch: Partial<GameActivity>): GameActivity => ({
  ...belarus, id: 'new', legacyId: '', ageMin: null, ageMax: null, players: { min: 1, max: null }, minutes: { min: null, max: null },
  ...patch,
})

afterEach(async () => {
  await i18n.changeLanguage('ru')
})

describe('conditions of a game activity (#4267)', () => {
  // Строки первого выпуска были текстами интерфейса `kidsMeta`/`adultsMeta`; теперь их собирают данные занятия.
  it.each([
    ['ru', 'От 6 лет · 2 игрока · 25–45 минут', '2 игрока · 35–60 минут'],
    ['be', 'Ад 6 гадоў · 2 гульцы · 25–45 хвілін', '2 гульцы · 35–60 хвілін'],
    ['uk', 'Від 6 років · 2 гравці · 25–45 хвилин', '2 гравці · 35–60 хвилин'],
    ['pl', 'Od 6 lat · 2 graczy · 25–45 minut', '2 graczy · 35–60 minut'],
    ['en', 'Ages 6+ · 2 players · 25–45 minutes', '2 players · 35–60 minutes'],
  ])('%s: keeps the wording the first-release decks had', async (locale, kidsLine, adultsLine) => {
    await i18n.changeLanguage(locale)
    expect(gameActivityConditions(kids)).toBe(kidsLine)
    expect(gameActivityConditions(adults)).toBe(adultsLine)
  })

  it('agrees the noun with the number', () => {
    expect(gameActivityConditions(game({ players: { min: 1, max: 1 }, minutes: { min: 1, max: 1 } }))).toBe('1 игрок · 1 минута')
    expect(gameActivityConditions(game({ players: { min: 2, max: 5 }, minutes: { min: 20, max: 22 } }))).toBe('2–5 игроков · 20–22 минуты')
    expect(gameActivityConditions(game({ ageMin: 8, ageMax: 12 }))).toBe('8–12 лет')
    expect(gameActivityConditions(game({ ageMin: 3, ageMax: 3 }))).toBe('3 года')
  })

  it('names an open range by the known bound', () => {
    expect(gameActivityConditions(game({ ageMax: 10 }))).toBe('До 10 лет')
    expect(gameActivityConditions(game({ players: { min: 3, max: null } }))).toBe('От 3 игроков')
    expect(gameActivityConditions(game({ minutes: { min: 15, max: null } }))).toBe('От 15 минут')
    expect(gameActivityConditions(game({ minutes: { min: null, max: 30 } }))).toBe('До 30 минут')
  })

  it('says nothing about a condition nobody filled in', () => {
    // «От одного игрока» без верхней границы — не условие.
    expect(gameActivityConditions(game({}))).toBe('')
    expect(gameActivityConditions(game({ minutes: { min: 10, max: 15 } }))).toBe('10–15 минут')
  })
})

describe('title and rules of a game activity (#4267)', () => {
  it('translates the country topics of the first release and marks other titles with their content language', async () => {
    await i18n.changeLanguage('en')
    expect(gameActivityTitle(belarus)).toEqual({ text: translate('gamesStatic:quizBelarus'), lang: undefined })
    expect(gameActivityTitle({ ...belarus, id: 'quiz-belarus', origin: 'api' })).toEqual({ text: 'Belarus', lang: undefined })
    expect(gameActivityTitle(game({ title: 'Литва' }))).toEqual({ text: 'Литва', lang: 'ru' })
  })

  it('takes the rules of the first-release decks from the interface and of other decks from their summary', async () => {
    await i18n.changeLanguage('pl')
    expect(gameActivityRules(kids)).toEqual({ text: translate('gamesStatic:kidsRules'), lang: undefined })
    expect(gameActivityRules(adults)).toEqual({ text: translate('gamesStatic:adultsRules'), lang: undefined })
    expect(gameActivityRules({ ...kids, legacyId: '', summary: 'Найдите пять дверей.' }))
      .toEqual({ text: 'Найдите пять дверей.', lang: 'ru' })
  })
})
