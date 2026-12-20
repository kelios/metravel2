import type React from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'

import { gamesStaticResources as en } from '@/i18n/locales/en/static/games_static'
import { gamesStaticResources as pl } from '@/i18n/locales/pl/static/games_static'
import { gamesStaticResources as mockRu } from '@/i18n/locales/ru/static/games_static'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let RoadQuizScreen: typeof import('@/components/games/RoadQuizScreen').default
let progressStore: typeof import('@/stores/gameProgressStore').useGameProgressStore

const mockPrompt = 'Как называется столица Польши?'
const mockChoices = [{ id: 'warsaw', label: 'Варшава' }, { id: 'krakow', label: 'Краков' }]
const mockEdition = {
  title: 'Польша',
  locale: 'ru' as const,
  questions: [{ id: 'one', prompt: mockPrompt, choices: mockChoices, correctChoiceId: 'warsaw' }],
}
const mockV2Levels = ['age-8-10', 'age-11-14', 'adult']
const mockV2Edition = {
  ...mockEdition,
  levels: mockV2Levels,
  questions: mockV2Levels.flatMap(level => Array.from({ length: 11 }, (_, i) => ({
    ...mockEdition.questions[0], id: `${level}-${i}`, level, prompt: `${level} question ${i}`,
    followUp: { kind: 'travel', href: '/travels/krakow' },
  }))),
}
let mockQuizNote: string

jest.mock('@/components/games/useGameActivities', () => ({
  useRoadQuiz: (quiz: { legacyId: string; payloadUrl?: string } | undefined) => ({
    data: !quiz ? undefined : quiz.legacyId === 'world' ? { ...mockEdition, title: 'Мир' }
      : quiz.payloadUrl?.startsWith('/quiz-') ? mockV2Edition : mockEdition,
  }),
}))
jest.mock('@/components/ui/LinkPressable', () => ({ href, children }: { href: string; children: React.ReactNode }) =>
  require('react').createElement('a', { href }, children),
)
// Вход в аккаунт включает синхронизацию с сервером (#4404) — её проверяет свой набор.
jest.mock('@/utils/games/gameProgressSync', () => ({ acquireGameProgressSync: () => () => undefined }))
const mockConfirm = jest.fn()
jest.mock('@/utils/confirmAction', () => ({ confirmAction: (...args: unknown[]) => mockConfirm(...args) }))
const mockAnalytics = jest.fn()
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
  sendAnalyticsEvent: (name: string, params: Record<string, unknown>) => mockAnalytics(name, params),
}))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => key === 'gamesStatic:quizNote' ? mockQuizNote
      // Строка очков игрока подставляется настоящей: параметр вызова обязан совпасть с её плейсхолдером.
      : key === 'gamesStatic:quizTeamName' ? mockRu.quizTeamName.replace('{{number}}', String(params?.number ?? ''))
        : key === 'gamesStatic:scorePlayer' ? mockRu.scorePlayer.replace(/\{\{(\w+)\}\}/g, (raw, name: string) => String(params?.[name] ?? raw))
        : key,
  }),
}))

const quizActivity = (id: string, dataUrl: string): GameActivity => manifestToGameActivities({
  revision: 'test',
  coloringIndexUrl: '/coloring.json',
  quizzes: [{ id, dataUrl, meta: {} }],
  decks: [],
  routeTasks: [],
  collections: [],
})[0]

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  // Фокус и прокрутка — web-файл пары `viewFocus`; Jest по умолчанию берёт native.
  jest.doMock('@/utils/viewFocus', () => jest.requireActual('@/utils/viewFocus.web'))
  RoadQuizScreen = require('@/components/games/RoadQuizScreen').default
  progressStore = require('@/stores/gameProgressStore').useGameProgressStore
  require('@/stores/authStore').useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})

afterEach(() => testDom.cleanup())

it.each([['pl', pl.quizNote], ['en', en.quizNote]])(
  'shows the catalog notice in %s before the Poland question while retaining Russian content semantics',
  (locale, note) => {
    mockQuizNote = note
    const { render, screen } = testDom
    const { container } = render(createElement(RoadQuizScreen, {
      quiz: quizActivity('poland', '/poland.json'),
    }))
    container.setAttribute('lang', locale)
    const notice = screen.getByText(note)
    const title = screen.getByRole('heading', { level: 1, name: 'Польша' })
    const prompt = screen.getByRole('heading', { level: 2, name: mockPrompt })
    const choice = screen.getByRole('button', { name: 'Варшава' })

    expect(notice.closest('[lang]')?.getAttribute('lang')).toBe(locale)
    expect(title.getAttribute('lang')).toBe('ru')
    expect(prompt.getAttribute('lang')).toBe('ru')
    expect(choice.closest('[lang]')?.getAttribute('lang')).toBe('ru')
    expect(notice.compareDocumentPosition(prompt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  },
)

it('draws answer options as full-width rows no lower than 48 px and the next action no lower than 44 px (#4410)', () => {
  mockQuizNote = mockRu.quizNote
  const { render, screen, fireEvent } = testDom
  render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland.json') }))
  for (const name of ['Варшава', 'Краков']) {
    expect(parseFloat(window.getComputedStyle(screen.getByRole('button', { name })).minHeight)).toBeGreaterThanOrEqual(48)
  }
  fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
  const next = screen.getByRole('button', { name: 'gamesStatic:quizResults' })
  expect(parseFloat(window.getComputedStyle(next).minHeight)).toBeGreaterThanOrEqual(44)
})

it('keeps the neighboring World round without the Poland notice', () => {
  mockQuizNote = en.quizNote
  const { render, screen } = testDom
  render(createElement(RoadQuizScreen, { quiz: quizActivity('world', '/world.json') }))
  expect(screen.getByRole('heading', { level: 1, name: 'Мир' }).getAttribute('lang')).toBe('ru')
  expect(screen.queryByText(mockQuizNote)).toBeNull()
})

it('brings the next action above the bottom dock after an answer (#4295)', () => {
  mockQuizNote = en.quizNote
  progressStore.setState({ byOwner: {} })
  const scrolled: { text: string; margin: string; options: unknown }[] = []
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = function (this: HTMLElement, options?: unknown) {
    scrolled.push({ text: this.textContent ?? '', margin: this.style.scrollMarginBottom, options })
  }
  try {
    const { render, screen, fireEvent } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-reveal.json') }))
    expect(scrolled).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))

    expect(scrolled).toHaveLength(1)
    expect(scrolled[0].text).toBe('gamesStatic:quizResults')
    expect(scrolled[0].margin).toContain('--mt-dock-h')
    expect(scrolled[0].options).toEqual({ block: 'nearest' })

    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))
    expect(scrolled).toHaveLength(2)
    // Финал (#4272): «Сыграть ещё раз» в ряду действий, который поднимается над доком.
    expect(scrolled[1].text).toContain('gamesStatic:replay')
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})

it('marks the chosen and the correct answers without dimming them (#4297)', () => {
  mockQuizNote = en.quizNote
  progressStore.setState({ byOwner: {} })
  HTMLElement.prototype.scrollIntoView = () => undefined
  const { render, screen, fireEvent, within } = testDom
  render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-marks.json') }))

  fireEvent.click(screen.getByRole('button', { name: 'Краков' }))

  expect(screen.queryByRole('button', { name: 'Краков' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()
  const items = screen.getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(items[0].textContent).toMatch(/Варшава.*gamesStatic:quizRightAnswer$/)
  expect(items[0].textContent).not.toContain('gamesStatic:quizYourAnswer')
  expect(items[1].textContent).toMatch(/Краков.*gamesStatic:quizYourAnswer$/)
  expect(within(items[0]).getByText('Варшава').getAttribute('lang')).toBe('ru')
  expect(within(items[1]).getByText('gamesStatic:quizYourAnswer').closest('[lang]')).toBeNull()
  for (const node of items.flatMap(item => [item, ...item.querySelectorAll<HTMLElement>('*')])) {
    expect(window.getComputedStyle(node).opacity).not.toBe('0.5')
  }
})

it('asks before restarting a started round and keeps it on cancel (#4297)', async () => {
  mockQuizNote = en.quizNote
  progressStore.setState({ byOwner: {} })
  HTMLElement.prototype.scrollIntoView = () => undefined
  const { render, screen, fireEvent, act } = testDom
  render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-restart.json') }))
  fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))

  // «Начать заново» живёт в меню «⋯» раунда (`games-round.md` → 1.2).
  const restartFromMenu = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:roundMenu' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:restartRound' })) })
  }
  mockConfirm.mockResolvedValueOnce(false)
  await restartFromMenu()
  expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'gamesStatic:restartConfirmTitle' }))
  expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()

  mockConfirm.mockResolvedValueOnce(true)
  await restartFromMenu()
  expect(screen.getByRole('button', { name: 'Варшава' })).toBeTruthy()
})

it('reports the quiz funnel: open, first move, completion (#4265)', () => {
  mockQuizNote = en.quizNote
  progressStore.setState({ byOwner: {} })
  mockAnalytics.mockReset()
  HTMLElement.prototype.scrollIntoView = () => undefined
  const { render, screen, fireEvent } = testDom
  render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-funnel.json') }))
  fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))

  expect(mockAnalytics.mock.calls.map(([name]) => name)).toEqual(['game_open', 'game_start', 'game_complete'])
  // #4272: занятие манифеста отчитывается адресом страницы — тем же slug, что у записи каталога.
  const shared = { activity_id: 'quiz-poland', kind: 'quiz', source: 'direct', event_category: 'games' }
  expect(mockAnalytics.mock.calls[0][1]).toMatchObject({ ...shared, content_locale: 'ru', auth_state: 'guest' })
  expect(mockAnalytics.mock.calls[1][1]).toMatchObject({ ...shared, edition: '/poland-funnel.json', resumed: false })
  expect(mockAnalytics.mock.calls[2][1]).toMatchObject({ ...shared, score: 1, total: 1, replay: false, duration_bucket: 'lt_2m' })

  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:replay' }))
  fireEvent.click(screen.getByRole('button', { name: 'Краков' }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))
  expect(mockAnalytics.mock.calls.slice(3).map(([name, params]) => [name, params.replay])).toEqual([
    ['game_start', undefined], ['game_complete', true],
  ])
  expect(mockAnalytics.mock.calls[4][1]).toMatchObject({ score: 0 })
})

it('keeps the round of a catalog quiz on the id of the first release and reports its slug (#4267)', () => {
  mockQuizNote = en.quizNote
  progressStore.setState({ byOwner: {} })
  mockAnalytics.mockReset()
  HTMLElement.prototype.scrollIntoView = () => undefined
  const fromApi: GameActivity = { ...quizActivity('poland', '/poland-api.json'), id: 'quiz-poland', origin: 'api', edition: 4 }
  const { render, screen, fireEvent } = testDom
  render(createElement(RoadQuizScreen, { quiz: fromApi }))
  // Оговорка о польской викторине привязана к занятию, а не к его адресу в каталоге (#4133).
  expect(screen.getByText(mockQuizNote)).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
  expect(Object.keys(progressStore.getState().byOwner.guest.activities)).toEqual(['quiz:poland'])
  expect(mockAnalytics.mock.calls[0][1]).toMatchObject({ activity_id: 'quiz-poland', kind: 'quiz' })
  expect(mockAnalytics.mock.calls[1][1]).toMatchObject({ activity_id: 'quiz-poland', edition: '4', resumed: false })
})

describe('progress that outlives the tab (#4274)', () => {
  const authStore = () => require('@/stores/authStore').useAuthStore as typeof import('@/stores/authStore').useAuthStore

  beforeEach(() => {
    mockQuizNote = en.quizNote
    progressStore.setState({ byOwner: {} })
    authStore().setState({ authReady: true, isAuthenticated: false, userId: null })
    HTMLElement.prototype.scrollIntoView = () => undefined
  })

  it('restores the answered question after a remount and keeps the completion across a new edition', () => {
    const { render, screen, fireEvent, cleanup } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-v1.json') }))
    fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
    cleanup()

    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-v1.json') }))
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))
    const done = progressStore.getState().byOwner.guest.activities['quiz:poland']
    expect(done).toMatchObject({ edition: '/poland-v1.json', status: 'completed', bestScore: 1 })
    expect(typeof done.firstCompletedAt).toBe('string')
    cleanup()

    // Новая редакция: раунд начинается заново, факт завершения остаётся.
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-v2.json') }))
    expect(screen.getByRole('button', { name: 'Варшава' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Краков' }))
    expect(progressStore.getState().byOwner.guest.activities['quiz:poland']).toMatchObject({
      edition: '/poland-v2.json', status: 'completed', bestScore: 1, firstCompletedAt: done.firstCompletedAt,
    })
  })

  it('does not show a round until the owner of the progress is known', () => {
    authStore().setState({ authReady: false })
    const { render, screen, act } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-wait.json') }))
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()
    expect(screen.getByText('gamesStatic:quizLoading')).toBeTruthy()

    act(() => { authStore().setState({ authReady: true }) })
    expect(screen.getByRole('button', { name: 'Варшава' })).toBeTruthy()
  })

  it('moves the guest round into the account after sign-in', () => {
    const { render, screen, fireEvent, act } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-adopt.json') }))
    fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))

    act(() => { authStore().setState({ isAuthenticated: true, userId: '7' }) })
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()
    expect(screen.getByRole('button', { name: 'gamesStatic:quizResults' })).toBeTruthy()
    expect(progressStore.getState().byOwner.guest).toBeUndefined()
    expect(progressStore.getState().byOwner.u7.activities['quiz:poland'].round).toEqual({ index: 0, score: 1, answer: 'warsaw' })
  })
})

describe('play modes of the round (#4272, games-round.md → 2)', () => {
  beforeEach(() => {
    mockQuizNote = en.quizNote
    progressStore.setState({ byOwner: {} })
    HTMLElement.prototype.scrollIntoView = () => undefined
  })

  it('hands the phone over before the question and counts the point of the player who answered', () => {
    const { render, screen, fireEvent } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-pass.json'), play: { mode: 'pass', players: 2 } }))
    expect(screen.getByTestId('game-pass-phone').textContent).toContain('gamesStatic:passTo')
    // Вопрос скрыт, пока игрок не взял телефон.
    expect(screen.queryByRole('button', { name: 'Варшава' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:ready' }))
    fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))
    const finale = screen.getByTestId('game-finale').textContent ?? ''
    expect(finale).toContain('gamesStatic:scoreboardTitle')
    expect(finale).toContain('Верных ответов: 1')
    expect(finale).toContain('Верных ответов: 0')
    expect(finale).not.toContain('{{')
  })

  it('lets the host reveal the options and the answer, then mark who was right', () => {
    const { render, screen, fireEvent } = testDom
    render(createElement(RoadQuizScreen, { quiz: quizActivity('poland', '/poland-aloud.json'), play: { mode: 'aloud', players: 3 } }))
    expect(screen.queryByText('Варшава')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:showChoices' }))
    expect(screen.getByText('Варшава')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:showAnswer' }))
    expect(screen.getAllByRole('button', { name: 'gamesStatic:playerName' })).toHaveLength(3)
    fireEvent.click(screen.getAllByRole('button', { name: 'gamesStatic:playerName' })[1])
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizResults' }))
    expect(screen.getByTestId('game-finale').textContent).toContain('gamesStatic:scoreboardLeader')
  })
})

it('restores a v2 level and its question/choice order without revealing the next step early', () => {
  progressStore.setState({ byOwner: {} })
  HTMLElement.prototype.scrollIntoView = () => undefined
  const { render, screen, fireEvent } = testDom
  const props = { quiz: quizActivity('poland', '/quiz-test-order.json') }
  const firstRender = render(createElement(RoadQuizScreen, props))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizLevelAdult' }))
  const prompt = screen.getByRole('heading', { name: /^adult question/ }).textContent
  const options = () => screen.getAllByRole('button').map(button => button.textContent).filter(text => text === 'Краков' || text === 'Варшава')
  const order = options()
  expect(order).toHaveLength(2)
  expect(screen.queryByRole('link', { name: 'gamesStatic:quizReadArticle' })).toBeNull()
  firstRender.unmount()
  render(createElement(RoadQuizScreen, props))
  expect(screen.getByRole('heading', { name: prompt! })).toBeTruthy()
  expect(options()).toEqual(order)
  fireEvent.click(screen.getByRole('button', { name: 'Варшава' }))
  expect(screen.getByRole('link', { name: 'gamesStatic:quizReadArticle' }).getAttribute('href')).toBe('/travels/krakow')
})

it('allows the passenger to reveal choices and credit multiple teams in a v2 round', () => {
  progressStore.setState({ byOwner: {} })
  HTMLElement.prototype.scrollIntoView = () => undefined
  const { render, screen, fireEvent, within } = testDom
  render(createElement(RoadQuizScreen, {
    quiz: quizActivity('poland', '/quiz-team-test.json'),
    play: { mode: 'aloud', players: 2 },
  }))
  fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:quizLevel8To10' }))
  expect(screen.queryByText('Варшава')).toBeNull()
  for (let index = 0; index < 10; index++) {
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:showChoices' }))
    fireEvent.click(screen.getByRole('button', { name: 'gamesStatic:showAnswer' }))
    if (index < 2) fireEvent.click(screen.getByRole('button', { name: 'Команда 1' }))
    if (index === 0) fireEvent.click(screen.getByRole('button', { name: 'Команда 2' }))
    fireEvent.click(screen.getByRole('button', { name: index === 9 ? 'gamesStatic:quizResults' : 'gamesStatic:quizNext' }))
  }
  const result = within(screen.getByTestId('game-scoreboard'))
  expect(result.getByText('Команда 1')).toBeTruthy()
  expect(result.getByText('Команда 2')).toBeTruthy()
  expect(result.getByText('Верных ответов: 2')).toBeTruthy()
  expect(result.getByText('Верных ответов: 1')).toBeTruthy()
})
