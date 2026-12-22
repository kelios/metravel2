import React, { type PropsWithChildren } from 'react'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { appStatsRange, type AppTelemetryStats, type AppTelemetryStatsQuery } from '@/api/appTelemetryStats'
import AppStatsScreen from '@/components/admin/appStats/AppStatsScreen'
import { useAuthStore } from '@/stores/authStore'

const mockFetchStats = jest.fn()
const mockReplace = jest.fn()
const mockViewport = { width: 1280 }

jest.mock('@/api/appTelemetryStats', () => {
  const actual = jest.requireActual<typeof import('@/api/appTelemetryStats')>('@/api/appTelemetryStats')
  return {
    ...actual,
    fetchAppTelemetryStats: (query: AppTelemetryStatsQuery) => mockFetchStats(query),
  }
})

// #4357: очередь сообщений о доступе — своя панель экрана; здесь приём выключен.
jest.mock('@/api/travelPointAccessReportQueue', () => ({
  ...jest.requireActual('@/api/travelPointAccessReportQueue'),
  fetchTravelPointAccessQueue: () => Promise.resolve({ access: 'disabled' }),
}))

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  useIsFocused: () => true,
}))

jest.mock('@/components/seo/LazyInstantSEO', () => () => null)

// Раскладку выбирает ширина окна; остальное в модуле (useBreakpoints у Chip) — настоящее.
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsive: () => ({ width: mockViewport.width }),
}))

const stats: AppTelemetryStats = {
  days: [{ date: '2026-10-27', new_installs: 2, active_installs: 5, sessions: 8 }],
  retention: {
    d1: { cohort_size: 10, retained: 4, rate: 40 },
    d7: { cohort_size: 8, retained: 2, rate: 25 },
    d30: { cohort_size: 0, retained: 0, rate: 0 },
  },
  crash_free: [{
    app_version: '1.2.3',
    platform: 'ios',
    sessions: 8,
    crashed_sessions: 1,
    crash_free_percent: 87.5,
  }],
  top_crashes: [{
    signature: 'abc',
    count: 3,
    installs_affected: 2,
    first_seen: '2026-10-20T10:00:00Z',
    last_seen: '2026-10-27T12:00:00Z',
    app_versions: ['1.2.3'],
    platforms: [],
    build_numbers: [],
    message: 'Boom in map',
    stack: 'at renderMap (MapScreen.tsx:10:5)',
  }],
  funnel: [
    { name: 'app_first_open', count: 2 },
    { name: 'app_open', count: 0 },
  ],
  builds: null,
}

// Сервер с фильтром сборок: Android 26 и 28 вышли под одной версией 1.0.7.
const statsWithBuilds: AppTelemetryStats = {
  ...stats,
  crash_free: [
    { app_version: '1.0.7', platform: 'android', sessions: 7, crashed_sessions: 3, crash_free_percent: 57.14 },
    { app_version: '1.0.8', platform: 'ios', sessions: 4, crashed_sessions: 1, crash_free_percent: 75 },
  ],
  top_crashes: [{
    ...stats.top_crashes[0],
    signature: 'exit',
    message: 'App terminated in foreground without a crash report',
    stack: '',
    app_versions: ['1.0.7', '1.0.8'],
    platforms: ['android', 'ios'],
    build_numbers: ['18', '28'],
  }],
  builds: [
    { platform: 'android', app_version: '1.0.7', build_number: '26', sessions: 4 },
    { platform: 'android', app_version: '1.0.7', build_number: '28', sessions: 3 },
    { platform: 'ios', app_version: '1.0.8', build_number: '18', sessions: 4 },
  ],
}

const emptyStats: AppTelemetryStats = {
  ...stats,
  days: [],
  crash_free: [],
  top_crashes: [],
  funnel: [{ name: 'app_open', count: 0 }],
}

const authSnapshot = {
  authReady: useAuthStore.getState().authReady,
  isSuperuser: useAuthStore.getState().isSuperuser,
  isAuthenticated: useAuthStore.getState().isAuthenticated,
  userId: useAuthStore.getState().userId,
}

const wrapperFor = (client: QueryClient) =>
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }

const renderScreen = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return await render(<AppStatsScreen />, { wrapper: wrapperFor(client) })
}

describe('экран статистики приложения (#2843)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockViewport.width = 1280
    mockFetchStats.mockResolvedValue(stats)
    useAuthStore.setState({ authReady: true, isSuperuser: true, isAuthenticated: true, userId: '1' })
  })

  afterEach(() => {
    useAuthStore.setState(authSnapshot)
  })

  it('гость и обычный пользователь не вызывают API и уходят на главную', async () => {
    useAuthStore.setState({ authReady: true, isSuperuser: false, isAuthenticated: false, userId: null })
    const guest = await renderScreen()
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'))
    expect(mockFetchStats).not.toHaveBeenCalled()
    await guest.unmount()

    mockReplace.mockClear()
    useAuthStore.setState({ authReady: true, isSuperuser: false, isAuthenticated: true, userId: '7' })
    const regular = await renderScreen()
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'))
    expect(mockFetchStats).not.toHaveBeenCalled()
    await regular.unmount()
  })

  it('до готовности сессии не ходит в API', async () => {
    useAuthStore.setState({ authReady: false, isSuperuser: false, isAuthenticated: false, userId: null })
    const view = await renderScreen()
    expect(view.getByTestId('app-stats-loading')).toBeTruthy()
    expect(mockFetchStats).not.toHaveBeenCalled()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('суперпользователь видит пять блоков и раскрывает стек', async () => {
    const view = await renderScreen()
    expect(await view.findByTestId('app-stats-days')).toBeTruthy()
    expect(view.getByTestId('app-stats-retention')).toBeTruthy()
    expect(view.getByTestId('app-stats-crash-free')).toBeTruthy()
    expect(view.getByTestId('app-stats-crashes')).toBeTruthy()
    expect(view.getByTestId('app-stats-funnel')).toBeTruthy()
    expect(view.queryByText('app_open')).toBeNull()
    expect(view.getByText(/app_first_open/)).toBeTruthy()

    await fireEvent.press(view.getByTestId('app-stats-crash-0'))
    expect(view.getByTestId('app-stats-crash-stack-0')).toBeTruthy()
    expect(view.getByText('at renderMap (MapScreen.tsx:10:5)')).toBeTruthy()
  })

  it('смена периода, платформы и версии меняет запрос', async () => {
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    const initial = appStatsRange(30)
    expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      ...initial,
      platform: '',
      appVersion: '',
      buildNumber: '',
      includeTest: false,
    }))

    await fireEvent.press(view.getByTestId('app-stats-period-7'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      ...appStatsRange(7),
      platform: '',
      appVersion: '',
    })))

    await fireEvent.press(view.getByTestId('app-stats-platform-ios'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'ios',
      appVersion: '',
    })))
    await view.findByTestId('app-stats-version-1.2.3')

    await fireEvent.press(view.getByTestId('app-stats-version-1.2.3'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'ios',
      appVersion: '1.2.3',
    })))

    // Тестовые устройства (#2978): включаются только переключателем, версия сохраняется.
    await fireEvent.press(view.getByTestId('app-stats-source-all'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'ios',
      appVersion: '1.2.3',
      includeTest: true,
    })))
    expect(view.getByTestId('app-stats-source-all').props.accessibilityState).toMatchObject({ selected: true })
  })

  it('на широком экране фильтры стоят колонкой рядом с данными, главные числа сверху', async () => {
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    expect(view.getByTestId('app-stats-sidebar')).toBeTruthy()
    expect(view.getByTestId('app-stats-filters')).toBeTruthy()
    expect(view.queryByTestId('app-stats-filters-toggle')).toBeNull()
    // 8 сессий, одна с падением: 87,5% без падений; две новые установки.
    expect(view.getByTestId('app-stats-summary-sessions').props.accessibilityLabel).toMatch(/: 8$/)
    expect(view.getByTestId('app-stats-summary-crashed').props.accessibilityLabel).toMatch(/: 1$/)
    expect(view.getByTestId('app-stats-summary-crash-free').props.accessibilityLabel).toMatch(/87[.,]5/)
    expect(view.getByTestId('app-stats-summary-installs').props.accessibilityLabel).toMatch(/: 2$/)
  })

  it('на узком экране фильтры свёрнуты в одну строку и раскрываются по нажатию', async () => {
    mockViewport.width = 390
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    expect(view.queryByTestId('app-stats-sidebar')).toBeNull()
    expect(view.queryByTestId('app-stats-filters')).toBeNull()
    const toggle = view.getByTestId('app-stats-filters-toggle')
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false })
    // Свёрнутая строка называет выбранное: по ней видно срез, не раскрывая фильтры.
    expect(view.getByText('Фильтры: 30 дней')).toBeTruthy()

    await fireEvent.press(toggle)
    expect(view.getByTestId('app-stats-filters')).toBeTruthy()
    await fireEvent.press(view.getByTestId('app-stats-platform-web'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({ platform: 'web' })))
    expect(view.getByTestId('app-stats-filters-toggle').props.accessibilityState).toMatchObject({ expanded: true })
  })

  it('сборка выбирается внутри версии и сбрасывается при смене версии', async () => {
    mockFetchStats.mockResolvedValue(statsWithBuilds)
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    // Без версии список сборок не показываем: номера разных версий перемешались бы.
    expect(view.queryByTestId('app-stats-build-all')).toBeNull()

    await fireEvent.press(view.getByTestId('app-stats-version-1.0.7'))
    expect(await view.findByTestId('app-stats-build-28')).toBeTruthy()
    expect(view.getByTestId('app-stats-build-26')).toBeTruthy()
    expect(view.queryByTestId('app-stats-build-18')).toBeNull()

    await fireEvent.press(view.getByTestId('app-stats-build-28'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      appVersion: '1.0.7',
      buildNumber: '28',
    })))

    await fireEvent.press(view.getByTestId('app-stats-version-1.0.8'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      appVersion: '1.0.8',
      buildNumber: '',
    })))
    expect(await view.findByTestId('app-stats-build-18')).toBeTruthy()

    await fireEvent.press(view.getByTestId('app-stats-filters-reset'))
    await waitFor(() => expect(view.queryByTestId('app-stats-build-all')).toBeNull())
    expect(view.queryByTestId('app-stats-filters-reset')).toBeNull()
  })

  it('смена платформы сбрасывает сборку, смена периода сохраняет её вместе с чипом', async () => {
    mockFetchStats.mockResolvedValue(statsWithBuilds)
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    await fireEvent.press(view.getByTestId('app-stats-version-1.0.7'))
    await fireEvent.press(await view.findByTestId('app-stats-build-28'))

    // Каталог нового периода ещё грузится: выбранная сборка не пропадает из фильтров.
    mockFetchStats.mockReturnValue(new Promise(() => {}))
    await fireEvent.press(view.getByTestId('app-stats-period-7'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      ...appStatsRange(7),
      appVersion: '1.0.7',
      buildNumber: '28',
    })))
    expect(view.getByTestId('app-stats-build-28').props.accessibilityState).toMatchObject({ selected: true })

    mockFetchStats.mockClear()
    mockFetchStats.mockResolvedValue(statsWithBuilds)
    await fireEvent.press(view.getByTestId('app-stats-platform-android'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({
      platform: 'android',
      appVersion: '1.0.7',
    })))
    for (const [query] of mockFetchStats.mock.calls) {
      expect(query.buildNumber).toBe('')
    }
    expect((await view.findByTestId('app-stats-build-all')).props.accessibilityState).toMatchObject({ selected: true })
  })

  it('сайт не завышает долю без падений, его сборки идут по числу сессий', async () => {
    mockFetchStats.mockResolvedValue({
      ...stats,
      crash_free: [
        ...stats.crash_free,
        { app_version: 'web', platform: 'web', sessions: 92, crashed_sessions: 0, crash_free_percent: 100 },
      ],
      builds: [
        { platform: 'web', app_version: 'web', build_number: 'ffff000011112222', sessions: 2 },
        { platform: 'web', app_version: 'web', build_number: '0a1b2c3d4e5f6a7b', sessions: 90 },
      ],
    })
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    expect(view.getByTestId('app-stats-summary-sessions').props.accessibilityLabel).toMatch(/: 100$/)
    expect(view.getByTestId('app-stats-summary-crash-free').props.accessibilityLabel).toMatch(/87[.,]5/)

    await fireEvent.press(view.getByTestId('app-stats-version-web'))
    await view.findByTestId('app-stats-build-all')
    expect(view.getAllByTestId(/^app-stats-build-(?!all)/).map((chip) => chip.props.testID)).toEqual([
      'app-stats-build-0a1b2c3d4e5f6a7b',
      'app-stats-build-ffff000011112222',
    ])
  })

  it('сервер без списка сборок: фильтра сборки нет и параметр не уходит', async () => {
    const view = await renderScreen()
    await view.findByTestId('app-stats-days')
    await fireEvent.press(view.getByTestId('app-stats-version-1.2.3'))
    await waitFor(() => expect(mockFetchStats).toHaveBeenCalledWith(expect.objectContaining({ appVersion: '1.2.3' })))
    expect(view.queryByTestId('app-stats-build-all')).toBeNull()
    for (const [query] of mockFetchStats.mock.calls) {
      expect(query.buildNumber).toBe('')
    }
  })

  it('падение без стека не предлагает его раскрыть и называет платформы и сборки', async () => {
    mockFetchStats.mockResolvedValue(statsWithBuilds)
    const view = await renderScreen()
    const crash = await view.findByTestId('app-stats-crash-0')
    expect(crash.props.accessibilityRole).toBeUndefined()
    expect(view.queryByTestId('app-stats-crash-stack-0')).toBeNull()
    expect(view.getByText(/Android, iPhone/)).toBeTruthy()
    expect(view.getByText(/18, 28/)).toBeTruthy()
  })

  it('пустой период показывает пустое состояние, ошибка — повтор', async () => {
    mockFetchStats.mockResolvedValue(emptyStats)
    const empty = await renderScreen()
    expect(await empty.findByTestId('app-stats-empty')).toBeTruthy()
    expect(empty.queryByTestId('app-stats-content')).toBeNull()
    await empty.unmount()

    mockFetchStats.mockRejectedValue(new Error('offline'))
    const failed = await renderScreen()
    expect(await failed.findByTestId('app-stats-error')).toBeTruthy()
    const callsBeforeRetry = mockFetchStats.mock.calls.length
    await fireEvent.press(failed.getByTestId('app-stats-retry'))
    await waitFor(() => expect(mockFetchStats.mock.calls.length).toBeGreaterThan(callsBeforeRetry))
  })
})
