import type React from 'react'
import type { GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameHuntPage: typeof import('@/components/games/GameHuntPage').default
const mockCheck = jest.fn()
const mockReport = jest.fn()

jest.mock('@/utils/viewFocus', () => ({ focusView: jest.fn(), revealView: jest.fn() }))
jest.mock('@/api/questAnswerCheck', () => ({ checkQuestStepAnswer: (...args: unknown[]) => mockCheck(...args) }))
jest.mock('@/components/games/gameActivityApi', () => ({ reportGameActivityEvent: (...args: unknown[]) => mockReport(...args) }))
jest.mock('@/components/games/GameIntro', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => require('react').createElement('section', null, children) }))
jest.mock('@/components/games/GamesPdfButton', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: ({ src, alt }: { src: string; alt: string }) => require('react').createElement('img', { src, alt }) }))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({ t: (key: string) => key }),
}))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  GameHuntPage = require('@/components/games/GameHuntPage').default
})

afterEach(() => {
  testDom.cleanup()
  mockCheck.mockReset()
  mockReport.mockReset()
})

const activity = {
  id: 'hunt-grodno-kolozha', origin: 'api', kind: 'hunt', contentLocale: 'ru', quietMode: true,
  payload: { schemaVersion: 1, details: [{ id: 'wall', questStepId: 125, prompt: 'Найди кладку.', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/wall.webp' }] },
} as GameActivity

it('uses only the existing server verdict, preserves the draft on errors and never scores the quiet hunt', async () => {
  const { render, screen, fireEvent, act } = testDom
  mockCheck.mockRejectedValueOnce(Error('network')).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  render(createElement(GameHuntPage, { activity, source: 'direct' }))
  expect(mockCheck).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  const input = screen.getByLabelText('gamesStatic:huntAnswer') as HTMLTextAreaElement
  const check = screen.getByTestId('game-hunt-check')
  fireEvent.change(input, { target: { value: 'Описание кладки' } })
  await act(async () => fireEvent.click(check))
  expect(screen.getByRole('alert').textContent).toBe('gamesStatic:huntCheckError')
  expect(input.value).toBe('Описание кладки')
  expect(mockReport).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(check))
  expect(screen.getByRole('alert').textContent).toBe('gamesStatic:quizIncorrect')
  await act(async () => fireEvent.click(check))
  expect(mockCheck).toHaveBeenLastCalledWith(125, 'Описание кладки', expect.any(AbortSignal))
  expect(screen.getByText('gamesStatic:quizCorrect')).toBeTruthy()
  expect(mockReport).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('game-hunt-next'))
  expect(screen.getByTestId('game-hunt-finished')).toBeTruthy()
  expect(mockReport).toHaveBeenCalledTimes(1)
  expect(mockReport).toHaveBeenCalledWith(activity, 'complete', 'direct')
  expect(screen.queryByText(/score|timer|points/i)).toBeNull()
})
