import type React from 'react'

import { gamesStaticResources as en } from '@/i18n/locales/en/static/games_static'
import { gamesStaticResources as pl } from '@/i18n/locales/pl/static/games_static'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let RoadQuizScreen: typeof import('@/components/games/RoadQuizScreen.web').default

const mockPrompt = 'Как называется столица Польши?'
const mockChoices = [{ id: 'warsaw', label: 'Варшава' }, { id: 'krakow', label: 'Краков' }]
const mockEdition = {
  title: 'Польша',
  locale: 'ru' as const,
  questions: [{ id: 'one', prompt: mockPrompt, choices: mockChoices, correctChoiceId: 'warsaw' }],
}
let mockQuizNote: string

jest.mock('@/components/games/gamesMedia', () => ({
  useRoadQuiz: ({ id }: { id: string }) => ({
    data: id === 'world' ? { ...mockEdition, title: 'Мир' } : mockEdition,
  }),
}))
jest.mock('@/components/ui/LinkPressable', () => () => null)
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key === 'gamesStatic:quizNote' ? mockQuizNote : key }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  RoadQuizScreen = require('@/components/games/RoadQuizScreen.web').default
})

afterEach(() => testDom.cleanup())

it.each([['pl', pl.quizNote], ['en', en.quizNote]])(
  'shows the catalog notice in %s before the Poland question while retaining Russian content semantics',
  (locale, note) => {
    mockQuizNote = note
    const { render, screen } = testDom
    const { container } = render(createElement(RoadQuizScreen, {
      quiz: { id: 'poland', dataUrl: '/poland.json' },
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

it('keeps the neighboring World round and unknown quiz fallback unchanged', () => {
  mockQuizNote = en.quizNote
  const { render, screen } = testDom
  const view = render(createElement(RoadQuizScreen, {
    quiz: { id: 'world', dataUrl: '/world.json' },
  }))
  expect(screen.getByRole('heading', { level: 1, name: 'Мир' }).getAttribute('lang')).toBe('ru')
  expect(screen.queryByText(mockQuizNote)).toBeNull()

  view.rerender(createElement(RoadQuizScreen, { quiz: undefined }))
  expect(screen.getByRole('alert').textContent).toBe('gamesStatic:quizLoadError')
  expect(screen.queryByText(mockQuizNote)).toBeNull()
})
