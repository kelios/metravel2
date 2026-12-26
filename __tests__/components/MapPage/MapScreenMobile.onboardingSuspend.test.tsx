import { render } from '@testing-library/react-native'

import { MapScreenMobile } from '@/components/MapPage/MapScreenParts/MapScreenMobile'

const mockOnboardingProps = jest.fn()

jest.mock('@/screens/tabs/mapDeferred', () => ({
  MapMobileLayout: () => null,
  MapOnboarding: (props: { suspendAutoOpen?: boolean }) => {
    mockOnboardingProps(props)
    return null
  },
}))

const baseProps = {
  travelsData: [],
  hasMore: false,
  refetchMapData: jest.fn(),
  loading: false,
  isFetching: false,
  isPlaceholderData: false,
  coordinates: null,
  transportMode: 'car',
  buildRouteTo: jest.fn(),
  travelsCount: 0,
  centerOnUser: jest.fn(),
  handleSelectSearchTab: jest.fn(),
  requestOpenBottomSheet: jest.fn(),
  filtersPanelProps: {},
  handleClearAllFilters: jest.fn(),
  handleExpandRadius: jest.fn(),
  shouldLoadOnboarding: true,
  isWeb: true,
  isMobile: true,
  isConnected: true,
  offlineIndicatorTop: 0,
}

describe('MapScreenMobile onboarding vs place card (#5461)', () => {
  beforeEach(() => {
    mockOnboardingProps.mockClear()
  })

  it('suspends the automatic tour while a place card is open', async () => {
    await render(
      <MapScreenMobile
        {...baseProps}
        selectedPlace={{ id: 1, name: 'Мирский замок' }}
      />,
    )

    expect(mockOnboardingProps).toHaveBeenCalledWith(
      expect.objectContaining({ suspendAutoOpen: true }),
    )
  })

  it('does not suspend the tour on a first visit without a selected place', async () => {
    await render(<MapScreenMobile {...baseProps} selectedPlace={null} />)

    expect(mockOnboardingProps).toHaveBeenCalledWith(
      expect.objectContaining({ suspendAutoOpen: false }),
    )
  })
})
