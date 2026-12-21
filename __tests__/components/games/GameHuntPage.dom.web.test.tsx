import type React from 'react'
import type { GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameHuntPage: typeof import('@/components/games/GameHuntPage').default
const mockCheck = jest.fn()
const mockReport = jest.fn()
const mockStart = jest.fn()
const mockComplete = jest.fn()

jest.mock('@/utils/viewFocus', () => ({ focusView: jest.fn(), revealView: jest.fn() }))
jest.mock('@/api/questAnswerCheck', () => ({ ...jest.requireActual('@/api/questAnswerCheck'), checkQuestStepAnswer: (...args: unknown[]) => mockCheck(...args) }))
jest.mock('@/utils/gameAnalytics', () => ({ ...jest.requireActual('@/utils/gameAnalytics'), trackGameStart: (...args: unknown[]) => mockStart(...args), trackGameComplete: (...args: unknown[]) => mockComplete(...args) }))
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
  mockStart.mockReset()
  mockComplete.mockReset()
  jest.useRealTimers()
})

const activity = {
  id: 'hunt-grodno-kolozha', edition: 1, origin: 'api', kind: 'hunt', contentLocale: 'ru', quietMode: true,
  payload: { schemaVersion: 1, details: [{ id: 'wall', questStepId: 125, prompt: 'Найди кладку.', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/wall.webp' }] },
} as GameActivity

it('uses only the existing server verdict, preserves the draft on errors and never scores the quiet hunt', async () => {
  const { render, screen, fireEvent, act } = testDom
  mockCheck.mockRejectedValueOnce(Error('network')).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  render(createElement(GameHuntPage, { activity, source: 'direct' }))
  expect(mockCheck).not.toHaveBeenCalled()
  expect(mockStart).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  expect(mockStart).toHaveBeenCalledTimes(1)
  expect(mockStart).toHaveBeenCalledWith({ activityId: activity.id, kind: 'hunt', source: 'direct' }, '1', false)
  const input = screen.getByLabelText('gamesStatic:quizYourAnswer') as HTMLTextAreaElement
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
  expect(mockStart).toHaveBeenCalledTimes(1)
  expect(mockComplete).toHaveBeenCalledTimes(1)
  expect(mockReport).toHaveBeenCalledTimes(1)
  expect(mockReport).toHaveBeenCalledWith(activity, 'complete', 'direct')
  expect(screen.queryByText(/score|timer|points/i)).toBeNull()
})


it.each([[3, 3], [undefined, 60]])('honors server 429 retry delay %s (fallback %s) without losing the draft', async (delay, seconds) => {
  const { render, screen, fireEvent, act } = testDom
  const { QuestAnswerCheckError } = require('@/api/questAnswerCheck') as typeof import('@/api/questAnswerCheck')
  jest.useFakeTimers()
  jest.setSystemTime(new Date(delay === undefined ? '2020-01-02T00:00:00Z' : '2020-01-01T00:00:00Z'))
  mockCheck.mockRejectedValueOnce(new QuestAnswerCheckError(429, delay)).mockResolvedValueOnce(true)
  render(createElement(GameHuntPage, { activity, source: 'direct' }))
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  const input = screen.getByLabelText('gamesStatic:quizYourAnswer') as HTMLTextAreaElement
  const check = screen.getByTestId('game-hunt-check')
  fireEvent.change(input, { target: { value: 'Описание кладки' } })
  await act(async () => fireEvent.click(check))
  expect(screen.getByTestId('game-hunt-retry-after')).toBeTruthy()
  expect(check.getAttribute('aria-disabled')).toBe('true')
  expect(input.value).toBe('Описание кладки')
  fireEvent.change(input, { target: { value: 'Уточнение кладки' } })
  fireEvent.click(check)
  expect(mockCheck).toHaveBeenCalledTimes(1)
  await act(async () => jest.advanceTimersByTimeAsync(seconds * 1000 - 1000))
  expect(check.getAttribute('aria-disabled')).toBe('true')
  await act(async () => jest.advanceTimersByTimeAsync(1000))
  expect(screen.queryByTestId('game-hunt-retry-after')).toBeNull()
  await act(async () => fireEvent.click(check))
  expect(mockCheck).toHaveBeenLastCalledWith(125, 'Уточнение кладки', expect.any(AbortSignal))
  expect(screen.getByText('gamesStatic:quizCorrect')).toBeTruthy()
  expect(mockStart).toHaveBeenCalledTimes(1)
})
