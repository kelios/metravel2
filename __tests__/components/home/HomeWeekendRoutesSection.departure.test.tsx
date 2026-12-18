import { act, render, fireEvent } from '@testing-library/react-native'
import { useQuery } from '@tanstack/react-query'
import HomeWeekendRoutesSection from '@/components/home/HomeWeekendRoutesSection'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

const mockPush = jest.fn()

jest.mock('@tanstack/react-query')
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({}),
}))
// Ширина вьюпорта решает раскладку секции; по умолчанию — телефон 390.
let mockViewport: { isPhone: boolean; isLargePhone: boolean; width: number } = {
  isPhone: true,
  isLargePhone: false,
  width: 390,
}

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ ...mockViewport }),
}))
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    text: '#111111',
    textMuted: '#666666',
    brand: '#aa7744',
    primary: '#bb8844',
    primarySoft: '#f6eee6',
    primaryText: '#7a5723',
    primaryAlpha30: 'rgba(187, 136, 68, 0.3)',
    surface: '#ffffff',
    backgroundSecondary: '#faf8f5',
    borderLight: '#e5ded4',
  }),
}))
jest.mock('@/utils/analytics', () => ({
  sendAnalyticsEvent: jest.fn(),
}))
jest.mock('@/components/listTravel/RenderTravelItem', () => {
  const { Text } = require('react-native')

  return function MockRenderTravelItem({
    item,
  }: {
    item: { name?: string; id?: string | number }
  }) {
    return <Text>{item.name ?? item.id}</Text>
  }
})

const mockUseQuery = useQuery as jest.MockedFunction<typeof useQuery>

describe('HomeWeekendRoutesSection departure controls', () => {
  beforeEach(() => {
    mockViewport = { isPhone: true, isLargePhone: false, width: 390 }
    mockUseQuery.mockReturnValue({
      data: {
        results: [
          { id: 1, name: 'Маршрут 1' },
          { id: 2, name: 'Маршрут 2' },
          { id: 3, name: 'Маршрут 3' },
          { id: 4, name: 'Маршрут 4' },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    } as any)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })


  it.each([390, 1440])('reuses the selected departure for the weekend map action at %ipx (#3599)', async width => {
    mockViewport = { width, isPhone: width === 390, isLargePhone: false }
    await act(() => useDepartureOriginStore.getState().setOrigin(null))
    try {
      const screen = await render(<HomeWeekendRoutesSection />)
      const map = screen.getByTestId('home-weekend-radius-map')
      expect(screen.getByTestId('departure-origin-choose')).toBeTruthy()
      expect(map.props.accessibilityLabel).toBe('Карта до 60 км · по умолчанию от Минска')
      await fireEvent.press(map)
      expect(mockPush).toHaveBeenLastCalledWith('/map?radius=60')

      await act(() => useDepartureOriginStore.getState().setOrigin({ name: 'Kraków', lat: 50.0647, lng: 19.945 }))
      expect(screen.getByTestId('departure-origin-name')).toHaveTextContent('Kraków')
      expect(screen.getByTestId('home-weekend-radius-map')).toHaveTextContent(/60.*Kraków/)
      expect(screen.getByTestId('home-weekend-radius-map').props.accessibilityLabel).not.toContain('Минска')
      await fireEvent.press(screen.getByTestId('home-weekend-radius-map'))
      expect(mockPush).toHaveBeenLastCalledWith('/map?radius=60')

      await fireEvent.press(screen.getByTestId('departure-origin-clear'))
      expect(screen.getByTestId('home-weekend-radius-map').props.accessibilityLabel).not.toContain('Kraków')
    } finally {
      await act(() => useDepartureOriginStore.getState().setOrigin(null))
    }
  })


  it('keeps the active city search when the weekend cards finish loading (#3599)', async () => {
    const settledQuery = mockUseQuery()
    mockUseQuery.mockReturnValue({ ...settledQuery, isLoading: true })
    await act(() => useDepartureOriginStore.getState().setOrigin(null))
    const view = await render(<HomeWeekendRoutesSection />)
    await fireEvent.press(view.getByTestId('departure-origin-choose'))
    await fireEvent.changeText(view.getByTestId('departure-origin-input'), 'Kraków')

    mockUseQuery.mockReturnValue(settledQuery)
    await view.rerender(<HomeWeekendRoutesSection />)
    expect(view.getByTestId('departure-origin-input').props.value).toBe('Kraków')
  })
})
