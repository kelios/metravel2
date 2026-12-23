import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { Alert, Platform, Text, StyleSheet } from 'react-native'

import CalendarScreen from '@/app/(tabs)/calendar'
import { resetScreenHeaderForTests, useActiveScreenHeader } from '@/components/layout/ScreenHeaderContext'
import { i18n, translate as i18nT } from '@/i18n'
import { formatDate } from '@/i18n/format'
import type { TravelStatusEntry } from '@/stores/travelStatusStore'

const mockPush = jest.fn()
const mockReplace = jest.fn()
const mockBack = jest.fn()
const mockSetParams = jest.fn()
const mockLoadLocal = jest.fn(() => Promise.resolve())
const mockSetStatus = jest.fn(() => Promise.resolve())
const mockRemoveStatus = jest.fn(() => Promise.resolve())
const mockShowToast = jest.fn(() => Promise.resolve())

let mockEntries: TravelStatusEntry[] = []
let mockParams: Record<string, string | undefined> = {}
let mockHeaderMobile = true

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack, setParams: mockSetParams, canGoBack: jest.fn(() => true) }),
  usePathname: jest.fn(() => '/calendar'),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react')
    React.useEffect(effect, [effect])
  },
}))

jest.mock('@/components/layout/ScreenHeaderContext', () => ({
  ...jest.requireActual('@/components/layout/ScreenHeaderContext'),
  useIsScreenHeaderMobile: () => mockHeaderMobile,
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    authReady: true,
    userId: '42',
  }),
}))

jest.mock('@/stores/travelStatusStore', () => {
  const actual = jest.requireActual('@/stores/travelStatusStore')
  return {
    ...actual,
    // #994: travelStatus на React Query — реактивный список + модульные функции.
    // Обёртки лениво читают mock-и (const'ы инициализируются после hoisted-import).
    useTravelStatus: () => mockEntries,
    loadTravelStatus: (...args: any[]) => mockLoadLocal(...args),
    setTravelStatus: (...args: any[]) => mockSetStatus(...args),
    removeTravelStatus: (...args: any[]) => mockRemoveStatus(...args),
  }
})

jest.mock('@/components/profile/ProfileCollectionHeader', () => {
  return function MockProfileCollectionHeader({ title, onBackPress }: { title: string; onBackPress: () => void }) {
    const { Pressable, Text, View } = require('react-native')
    const { useIsScreenHeaderMobile } = require('@/components/layout/ScreenHeaderContext')
    if (useIsScreenHeaderMobile()) return null
    return (
      <View>
        <Text>{title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBackPress}>
          <Text>Назад</Text>
        </Pressable>
      </View>
    )
  }
})

jest.mock('@/utils/toast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}))

jest.mock('@/components/calendar/MiniCalendar', () => {
  return function MockMiniCalendar({ focusDate, selectedDate, onDayPress, onMonthChange }: any) {
    const { Pressable, Text, View } = require('react-native')
    return (
      <View testID="mini-calendar">
        <Text testID="mini-calendar-focus">{String(focusDate ?? '')}</Text>
        <Text testID="mini-calendar-selected">{String(selectedDate ?? '')}</Text>
        <Pressable testID="mini-calendar-next" onPress={() => onMonthChange?.('2027-01')} />
        <Pressable testID="mini-calendar-day" onPress={() => onDayPress?.('2027-01-15')} />
      </View>
    )
  }
})

jest.mock('@/components/ui/UnifiedTravelCard', () => {
  return function MockUnifiedTravelCard({ title, contentSlot, onPress, testID }: any) {
    const { Pressable, Text } = require('react-native')
    return (
      <Pressable onPress={onPress} testID={testID}>
        <Text>{title}</Text>
        {contentSlot}
      </Pressable>
    )
  }
})

jest.mock('@/components/seo/LazyInstantSEO', () => {
  return function MockInstantSEO() {
    return null
  }
})

jest.mock('@/components/ui/SkeletonLoader', () => ({
  SkeletonLoader: () => {
    const { View } = require('react-native')
    return <View testID="skeleton-loader" />
  },
}))

jest.mock('@/components/ui/EmptyState', () => {
  return function MockEmptyState({ title, action }: any) {
    const { Pressable, Text, View } = require('react-native')
    return (
      <View>
        <Text>{title}</Text>
        {action ? <Pressable onPress={action.onPress}><Text>{action.label}</Text></Pressable> : null}
      </View>
    )
  }
})

const makeEntry = (extra?: Partial<TravelStatusEntry>): TravelStatusEntry => ({
  id: 123,
  type: 'travel',
  title: 'Test Travel',
  url: '/travels/test-travel',
  country: 'Беларусь',
  status: 'planned',
  plannedDate: '2026-07-15',
  addedAt: 1000,
  ...extra,
})

describe('CalendarScreen status editor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const confirmButton = buttons?.find((button) => button.style === 'destructive') ?? buttons?.[1]
      confirmButton?.onPress?.()
    })
    mockEntries = [makeEntry()]
    mockParams = {}
    mockHeaderMobile = true
  })


  afterEach(() => {
    jest.restoreAllMocks()
    resetScreenHeaderForTests()
  })

  // #2099 / NATIVE-DUP-BACK-AFFORDANCE-001: на телефоне (web и native) «←» и заголовок
  // рисует HeaderContextBar по декларации useScreenHeader, тело без второго «Назад».
  it.each(['android', 'ios', 'web'])('%s: на телефоне в основном списке нет второго «Назад», шапка объявлена', async (os) => {
    const prevOS = Platform.OS
    ;(Platform.OS as any) = os
    try {
      const Probe = () => <Text testID="active-header-title">{useActiveScreenHeader()?.title ?? ''}</Text>
      await render(<><CalendarScreen /><Probe /></>)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))
      expect(screen.queryByText('Назад')).toBeNull()
      expect(screen.getByTestId('active-header-title').props.children).toBe('Мой календарь')
    } finally {
      ;(Platform.OS as any) = prevOS
    }
  })

  it('web desktop: в основном списке своя шапка с «Назад» одна', async () => {
    mockHeaderMobile = false
    const prevOS = Platform.OS
    ;(Platform.OS as any) = 'web'
    try {
      await render(<CalendarScreen />)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))
      expect(screen.getAllByText('Назад')).toHaveLength(1)
    } finally {
      ;(Platform.OS as any) = prevOS
    }
  })

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('localizes a travel date in metadata, button and accessible name (%s)', async (lang) => {
    const previous = i18n.language
    await act(async () => { await i18n.changeLanguage(lang) })
    try {
      mockEntries = [makeEntry({ plannedDate: '2026-07-28' })]
      await render(<CalendarScreen />)
      const date = formatDate(new Date(2026, 6, 28), { day: 'numeric', month: 'long', year: 'numeric' })
      expect(date).not.toBe('2026-07-28')
      const meta = i18nT('calendar:components.screens.calendar.calendarScreen_parts.data_value1_c4a5ab0c', { value1: date })
      expect(screen.getByText(meta)).toBeTruthy()
      expect(screen.getByText(date)).toBeTruthy()
      const edit = screen.getByLabelText(i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_datu_value1_234c04d5', { value1: date }))
      await fireEvent.press(edit)
      expect(mockEntries[0].plannedDate).toBe('2026-07-28')
      expect(mockSetStatus).not.toHaveBeenCalled()
    } finally {
      await act(async () => { await i18n.changeLanguage(previous) })
    }
  })

  it('allows changing calendar status from planned to visited', async () => {
    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    await fireEvent.press(screen.getByLabelText(i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_datu_value1_234c04d5', { value1: formatDate(new Date(2026, 6, 15), { day: 'numeric', month: 'long', year: 'numeric' }) })))
    await fireEvent.press(screen.getAllByRole('button', { name: 'Был' }).at(-1)!)

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Сохранить дату' }))
    })

    expect(mockSetStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 123,
        status: 'visited',
        visitedDate: '2026-07-15',
      }),
      '42'
    )
  })

  it('allows deleting an explicit status from calendar', async () => {
    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    await fireEvent.press(screen.getByLabelText(i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_datu_value1_234c04d5', { value1: formatDate(new Date(2026, 6, 15), { day: 'numeric', month: 'long', year: 'numeric' }) })))

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Удалить из календаря' }))
    })

    expect(mockRemoveStatus).toHaveBeenCalledWith(123, '42')
  })

  it('removes an authored future route from plans by moving it to visited', async () => {
    mockEntries = [makeEntry({ isAuthoredTravel: true })]
    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Убрать «Test Travel» из планов' }))
    })

    expect(mockSetStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: 123, status: 'visited', isAuthoredTravel: true }),
      '42'
    )
    expect(mockRemoveStatus).not.toHaveBeenCalled()
    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'info' }))
  })

  it('keeps an authored route actionable when the status mutation fails', async () => {
    mockEntries = [makeEntry({ isAuthoredTravel: true })]
    mockSetStatus.mockRejectedValueOnce(new Error('network'))
    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Убрать «Test Travel» из планов' }))
    })

    expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
    expect(mockRemoveStatus).not.toHaveBeenCalled()
  })

  it('returns to profile even when calendar has no useful history entry', async () => {
    // Своя шапка с «Назад» есть на desktop; на телефоне кнопку рисует
    // глобальный HeaderContextBar вне этого экрана (#2099).
    mockHeaderMobile = false
    const prevOS = Platform.OS
    ;(Platform.OS as any) = 'web'
    try {
      await render(<CalendarScreen />)

      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))
      await fireEvent.press(screen.getByRole('button', { name: 'Назад' }))

      expect(mockReplace).toHaveBeenCalledWith('/profile')
      expect(mockBack).not.toHaveBeenCalled()
    } finally {
      ;(Platform.OS as any) = prevOS
    }
  })

  it('shows empty state when the user has no explicit travel statuses', async () => {
    mockEntries = []

    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    expect(screen.getByText('Нет запланированных поездок')).toBeTruthy()
    expect(screen.queryByText('Test Travel')).toBeNull()
  })

  it('opens the tab requested by profile status links', async () => {
    mockParams = { status: 'visited' }
    mockEntries = [makeEntry({ status: 'visited', visitedDate: '2026-06-20', plannedDate: undefined })]

    await render(<CalendarScreen />)

    await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

    expect(screen.getByText('Test Travel')).toBeTruthy()
    expect(screen.queryByText('Нет запланированных поездок')).toBeNull()
  })

  it('keeps the dated and undated calendar card actions at a 44dp minimum', async () => {
    mockEntries = [makeEntry({ id: 1, title: 'Dated Trip', plannedDate: '2027-01-15' }),
      makeEntry({ id: 2, title: 'Undated Trip', plannedDate: undefined, visitedDate: undefined })]
    await render(<CalendarScreen />)
    const dated = screen.getByLabelText(i18nT('calendar:components.screens.calendar.calendarScreen_parts.izmenit_datu_value1_234c04d5', { value1: formatDate(new Date(2027, 0, 15), { day: 'numeric', month: 'long', year: 'numeric' }) }))
    expect(StyleSheet.flatten(dated.props.style)).toMatchObject({ minWidth: 44, minHeight: 44 })
    const undated = screen.getByLabelText(i18nT('sharedStatic:cardAction.accessibleName', { action: i18nT('calendar:components.screens.calendar.calendarScreen_parts.dobavit_datu_6851e94d'), name: 'Undated Trip' }))
    expect(StyleSheet.flatten(undated.props.style)).toMatchObject({ minWidth: 44, minHeight: 44 })
  })

  // #4100: раздел, месяц и день восстанавливаются из адреса после F5 и «Назад».
  describe('URL state', () => {
    it('restores tab, month and day from query params', async () => {
      mockParams = { status: 'visited', month: '2027-01', date: '2027-01-15' }
      mockEntries = [
        makeEntry({ id: 1, title: 'January Trip', status: 'visited', visitedDate: '2027-01-15', plannedDate: undefined }),
        makeEntry({ id: 2, title: 'March Trip', status: 'visited', visitedDate: '2027-03-02', plannedDate: undefined }),
      ]

      await render(<CalendarScreen />)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

      expect(screen.getByTestId('mini-calendar-focus').props.children).toBe('2027-01-01')
      expect(screen.getByTestId('mini-calendar-selected').props.children).toBe('2027-01-15')
      expect(screen.getByText('January Trip')).toBeTruthy()
      expect(screen.queryByText('March Trip')).toBeNull()
      expect(mockSetParams).not.toHaveBeenCalled()
    })

    it('opens the month of the selected day when only the day is in the address', async () => {
      mockParams = { date: '2027-01-15' }
      mockEntries = [makeEntry({ plannedDate: '2026-12-20' })]

      await render(<CalendarScreen />)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

      expect(screen.getByTestId('mini-calendar-focus').props.children).toBe('2027-01-15')
      expect(screen.getByTestId('mini-calendar-selected').props.children).toBe('2027-01-15')
    })

    it('writes month, day and tab changes into query params', async () => {
      mockEntries = [makeEntry({ plannedDate: '2026-12-20' })]

      await render(<CalendarScreen />)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

      await fireEvent.press(screen.getByTestId('mini-calendar-next'))
      expect(mockSetParams).toHaveBeenLastCalledWith({ status: undefined, month: '2027-01', date: undefined })

      // Адрес обновился — экран читает новое состояние из query.
      mockParams = { month: '2027-01' }
      await screen.rerender(<CalendarScreen />)
      await fireEvent.press(screen.getByTestId('mini-calendar-day'))
      expect(mockSetParams).toHaveBeenLastCalledWith({ status: undefined, month: '2027-01', date: '2027-01-15' })

      // Повторный выбор того же дня снимает фильтр, месяц остаётся.
      mockParams = { month: '2027-01', date: '2027-01-15' }
      await screen.rerender(<CalendarScreen />)
      await fireEvent.press(screen.getByTestId('mini-calendar-day'))
      expect(mockSetParams).toHaveBeenLastCalledWith({ status: undefined, month: '2027-01', date: undefined })

      // Смена раздела сбрасывает месяц и день.
      await fireEvent.press(screen.getByText('Был'))
      expect(mockSetParams).toHaveBeenLastCalledWith({ status: 'visited', month: undefined, date: undefined })
    })

    it('ignores malformed params and opens the clean calendar', async () => {
      mockParams = { status: 'archive', month: '2027-13', date: '2027-02-30' }
      mockEntries = [makeEntry({ plannedDate: '2026-12-20' })]

      await render(<CalendarScreen />)
      await waitFor(() => expect(mockLoadLocal).toHaveBeenCalledWith('42'))

      expect(screen.getByText('Test Travel')).toBeTruthy()
      expect(screen.getByTestId('mini-calendar-focus').props.children).toBe('2026-12-20')
      expect(screen.getByTestId('mini-calendar-selected').props.children).toBe('')
      expect(mockSetParams).not.toHaveBeenCalled()

      // Первое действие пользователя заменяет мусор валидными значениями.
      await fireEvent.press(screen.getByTestId('mini-calendar-next'))
      expect(mockSetParams).toHaveBeenLastCalledWith({ status: undefined, month: '2027-01', date: undefined })
    })
  })
})
