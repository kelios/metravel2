import type React from 'react'
import type { GameActivity } from '@/components/games/gameActivity'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let GameHuntPage: typeof import('@/components/games/GameHuntPage').default
const mockCheck = jest.fn()
const mockReport = jest.fn()
const mockStart = jest.fn()
const mockComplete = jest.fn()
const mockApproach = jest.fn()
const mockOpenApproach = jest.fn()
const mockOpenWebWindow = jest.fn()
jest.mock('@/components/games/huntApproach', () => ({
  ...jest.requireActual('@/components/games/huntApproach'),
  fetchHuntApproach: (...args: unknown[]) => mockApproach(...args),
}))
jest.mock('@/utils/externalLinks', () => ({
  ...jest.requireActual('@/utils/externalLinks'), openExternalUrl: (...args: unknown[]) => mockOpenApproach(...args),
  openWebWindow: (...args: unknown[]) => mockOpenWebWindow(...args),
}))

jest.mock('@/utils/viewFocus', () => ({ focusView: jest.fn(), revealView: jest.fn() }))
jest.mock('@/api/questAnswerCheck', () => ({ ...jest.requireActual('@/api/questAnswerCheck'), checkQuestStepAnswer: (...args: unknown[]) => mockCheck(...args) }))
jest.mock('@/utils/gameAnalytics', () => ({ ...jest.requireActual('@/utils/gameAnalytics'), trackGameStart: (...args: unknown[]) => mockStart(...args), trackGameComplete: (...args: unknown[]) => mockComplete(...args) }))
jest.mock('@/components/games/gameActivityApi', () => ({
  reportGameActivityEvent: (...args: unknown[]) => mockReport(...args),
}))
jest.mock('@/components/games/GameIntro', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => require('react').createElement('section', null, children) }))
jest.mock('@/components/games/GamesPdfButton', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: ({ src, alt }: { src: string; alt: string }) => require('react').createElement('img', { src, alt }) }))
jest.mock('@/i18n/LocaleProvider', () => ({
  ...jest.requireActual('@/i18n/LocaleProvider'),
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${Object.values(params).join(' ')}` : key),
  }),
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
  mockApproach.mockReset()
  mockOpenApproach.mockReset()
  mockOpenWebWindow.mockReset()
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

it('approach is explicit live-only, rechecked before map action, and a withdrawn point falls back without navigation', async () => {
  const { render, screen, fireEvent, act } = testDom
  const fallback = '/quests/11/fixture-route'
  const point = { latitude: 50.11, longitude: 20.12 }
  mockApproach.mockResolvedValueOnce({ point, fallback })
    .mockResolvedValueOnce({ point: null, fallback })
  const tab = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
  mockOpenWebWindow.mockReturnValueOnce(tab)
  const hunt = { ...activity, bindings: [{ targetType: 'quest', targetId: 'fixture-route', questCityId: 11,
    label: 'Unused', travelSlug: null }] } as GameActivity
  render(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
  expect(mockApproach).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  expect(mockApproach).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
  expect(mockApproach).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId('hunt-approach-map')).toBeTruthy()
  expect(mockOpenApproach).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-map')))
  expect(mockApproach).toHaveBeenCalledTimes(2)
  expect(mockOpenApproach).not.toHaveBeenCalled()
  expect(mockOpenWebWindow).toHaveBeenCalledWith('about:blank', { windowFeatures: '' })
  expect(tab.location.replace).not.toHaveBeenCalled()
  expect(tab.close).toHaveBeenCalledTimes(1)
  expect(screen.queryByTestId('hunt-approach-map')).toBeNull()
  expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
  expect(mockCheck).not.toHaveBeenCalled()
})

it('navigates only when the chosen point remains exactly the same and keeps answer checking separate', async () => {
  const { render, screen, fireEvent, act } = testDom
  const geolocation = jest.fn()
  Object.defineProperty(global.navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: geolocation } })
  const verified = { point: { latitude: 50.11, longitude: 20.12 }, fallback: null }
  mockApproach.mockResolvedValue(verified)
  const tab = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
  mockOpenWebWindow.mockReturnValueOnce(tab)
  render(createElement(GameHuntPage, { activity, source: 'direct' }))
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-map')))
  expect(mockOpenApproach).not.toHaveBeenCalled()
  expect(mockOpenWebWindow).toHaveBeenCalledWith('about:blank', { windowFeatures: '' })
  expect(tab.location.replace).toHaveBeenCalledTimes(1)
  expect(tab.close).not.toHaveBeenCalled()
  const url = new URL(tab.location.replace.mock.calls[0][0])
  expect(url.searchParams.get('query')).toBe('50.11,20.12')
  expect(url.searchParams.has('origin')).toBe(false)
  expect(geolocation).not.toHaveBeenCalled()
  expect(mockCheck).not.toHaveBeenCalled()
})

it('closes the reserved tab and never navigates if the live recheck body times out', async () => {
  const { render, screen, fireEvent, act } = testDom
  const verified = { point: { latitude: 50.11, longitude: 20.12 }, fallback: null }
  let reject!: (error: Error) => void
  mockApproach.mockResolvedValueOnce(verified).mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
  const tab = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
  mockOpenWebWindow.mockReturnValueOnce(tab)
  render(createElement(GameHuntPage, { activity, source: 'direct' }))
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-map')))
  expect(tab.close).not.toHaveBeenCalled()
  const error = new Error('proof timed out'); error.name = 'TimeoutError'
  await act(async () => reject(error))
  expect(tab.close).toHaveBeenCalledTimes(1)
  expect(tab.location.replace).not.toHaveBeenCalled()
  expect(screen.queryByTestId('hunt-approach-map')).toBeNull()
  expect(screen.getByText('gamesStatic:huntApproachFailed')).toBeTruthy()
})

it('does not resurrect a withdrawn binding during retries, offline or blur, and closes a reserved tab on blur', async () => {
  const { render, screen, fireEvent, act } = testDom
  const { onlineManager } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const focus = jest.spyOn(require('expo-router'), 'useIsFocused').mockReturnValue(true)
  onlineManager.setOnline(true)
  const hunt = { ...activity, bindings: [{ targetType: 'quest', targetId: 'old-fixture-route', questCityId: 11,
    label: 'Unused', travelSlug: null }] } as GameActivity
  const verified = { point: { latitude: 50.11, longitude: 20.12 }, fallback: null }
  let late!: (value: typeof verified) => void
  mockApproach.mockResolvedValueOnce({ point: null, fallback: null })
    .mockResolvedValueOnce(verified)
    .mockReturnValueOnce(new Promise(resolve => { late = resolve }))
  const tab = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
  mockOpenWebWindow.mockReturnValueOnce(tab)
  const page = render(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
  try {
    fireEvent.click(screen.getByText('gamesStatic:huntStart'))
    expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => { onlineManager.setOnline(false) })
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => { onlineManager.setOnline(true) })
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
    expect(screen.getByTestId('hunt-approach-map')).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-map')))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    const signal = mockApproach.mock.calls[2][2] as AbortSignal
    focus.mockReturnValue(false)
    page.rerender(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
    expect(tab.close).toHaveBeenCalledTimes(1)
    expect(signal.aborted).toBe(true)
    await act(async () => late(verified))
    expect(tab.location.replace).not.toHaveBeenCalled()
    focus.mockReturnValue(true)
    page.rerender(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    expect(screen.queryByTestId('hunt-approach-map')).toBeNull()
  } finally {
    focus.mockRestore()
    onlineManager.setOnline(true)
  }
})

it('retains the activity binding withdrawal across details, cancels navigation synchronously and resets for a new edition', async () => {
  const { render, screen, fireEvent, act } = testDom
  const point = { latitude: 50.11, longitude: 20.12 }
  const verified = { point, fallback: null }
  let late!: (value: typeof verified) => void
  mockApproach.mockResolvedValueOnce({ point: null, fallback: null })
    .mockResolvedValueOnce(verified)
    .mockReturnValueOnce(new Promise(resolve => { late = resolve }))
  mockCheck.mockResolvedValue(true)
  const tab = { closed: false, close: jest.fn(), location: { replace: jest.fn() } }
  mockOpenWebWindow.mockReturnValueOnce(tab)
  const hunt = { ...activity, bindings: [{ targetType: 'quest', targetId: 'old-fixture-route', questCityId: 11,
    label: 'Unused', travelSlug: null }], payload: { schemaVersion: 1, details: [
      { id: 'wall', questStepId: 125, prompt: 'First fixture', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/wall.webp' },
      { id: 'window', questStepId: 126, prompt: 'Second fixture', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/window.webp' },
    ] } } as GameActivity
  const page = render(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
  fireEvent.click(screen.getByText('gamesStatic:huntStart'))
  expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
  expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
  await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-map')))
  const signal = mockApproach.mock.calls[2][2] as AbortSignal
  fireEvent.change(screen.getByTestId('game-hunt-answer'), { target: { value: 'Fixture answer' } })
  await act(async () => fireEvent.click(screen.getByTestId('game-hunt-check')))
  fireEvent.click(screen.getByTestId('game-hunt-next'))
  expect(screen.getByText('Second fixture')).toBeTruthy()
  expect(tab.close).toHaveBeenCalledTimes(1)
  expect(signal.aborted).toBe(true)
  expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
  expect(screen.queryByTestId('hunt-approach-map')).toBeNull()
  await act(async () => late(verified))
  expect(tab.location.replace).not.toHaveBeenCalled()
  expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
  page.rerender(createElement(GameHuntPage, { activity: { ...hunt, edition: 2 }, source: 'direct' }))
  expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
})

it.each(['cached', 'confirmed'] as const)('retires a %s binding after a live failure across retry, offline, focus and detail changes', async bindingState => {
  const { render, screen, fireEvent, act } = testDom
  const { onlineManager } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const focus = jest.spyOn(require('expo-router'), 'useIsFocused').mockReturnValue(true)
  onlineManager.setOnline(true)
  const hunt = { ...activity, bindings: [{ targetType: 'quest', targetId: 'old-fixture-route', questCityId: 11,
    label: 'Unused', travelSlug: null }], payload: { schemaVersion: 1, details: [
      { id: 'wall', questStepId: 125, prompt: 'First fixture', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/wall.webp' },
      { id: 'window', questStepId: 126, prompt: 'Second fixture', imageUrl: 'https://metravel.by/travel-games-media/hunt-01/window.webp' },
    ] } } as GameActivity
  const fresh = { point: null, fallback: '/quests/12/fresh-fixture-route' }
  let resolve!: (value: typeof fresh) => void
  if (bindingState === 'confirmed') mockApproach.mockResolvedValueOnce({ point: null, fallback: '/quests/11/old-fixture-route' })
  mockApproach.mockRejectedValueOnce(new Error('Current hunt unavailable'))
    .mockReturnValueOnce(new Promise<typeof fresh>(done => { resolve = done }))
    .mockResolvedValueOnce(fresh)
  mockCheck.mockResolvedValue(true)
  const page = render(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
  try {
    fireEvent.click(screen.getByText('gamesStatic:huntStart'))
    expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
    if (bindingState === 'confirmed') {
      await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
      expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
    }
    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
    expect(screen.getByText('gamesStatic:huntApproachFailed')).toBeTruthy()
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()

    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
    expect(screen.getByText('gamesStatic:huntApproachLoading')).toBeTruthy()
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => onlineManager.setOnline(false))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => onlineManager.setOnline(true))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    focus.mockReturnValue(false)
    page.rerender(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
    focus.mockReturnValue(true)
    page.rerender(createElement(GameHuntPage, { activity: hunt, source: 'direct' }))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()

    fireEvent.change(screen.getByTestId('game-hunt-answer'), { target: { value: 'Fixture answer' } })
    await act(async () => fireEvent.click(screen.getByTestId('game-hunt-check')))
    fireEvent.click(screen.getByTestId('game-hunt-next'))
    expect(screen.getByText('Second fixture')).toBeTruthy()
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => resolve(fresh))
    expect(screen.queryByTestId('hunt-approach-related')).toBeNull()
    await act(async () => fireEvent.click(screen.getByTestId('hunt-approach-check')))
    expect(screen.getByTestId('hunt-approach-related')).toBeTruthy()
    expect(mockApproach.mock.calls.at(-1)?.[1]).toMatchObject({ id: 'window', questStepId: 126 })
  } finally {
    focus.mockRestore()
    onlineManager.setOnline(true)
  }
})
