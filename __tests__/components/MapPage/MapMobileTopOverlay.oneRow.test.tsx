/**
 * Ряд карты на телефоне — одна строка (12.12.2026). Сводка радиуса
 * («200 км · Гиссен ⌄») больше не стоит ярусом под рядом кнопок: значение — бейдж
 * кнопки ◎, полная сводка — в её имени и в поповере радиуса, где пилюля ведёт в
 * выбор старта и сначала закрывает карточку.
 */
import { cleanup, fireEvent, render, within } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { MapMobileTopOverlay } from '@/components/MapPage/MapMobile/MapMobileTopOverlay'
import { getMapTopStackOffsets } from '@/components/MapPage/MapMobile/MapMobileTopOverlay.styles'
import { getThemedColors } from '@/constants/designSystem'
import { useMapPanelStore } from '@/stores/mapPanelStore'

const colors = getThemedColors(false) as any
const summary = '200 км · Гиссен'

const baseProps = {
  colors,
  topInset: 0,
  viewportWidth: 375,
  radiusBadge: '200',
  radiusSummary: summary,
  onToggleRadius: jest.fn(),
  onToggleLayers: jest.fn(),
  onOpenFilters: jest.fn(),
  onCenterOnUser: jest.fn(),
  onShowAllPlaces: jest.fn(),
  onOpenList: jest.fn(),
  listBadge: '78',
  radiusOptions: [{ id: '200', name: '200 км' }],
  radiusValue: '200',
  onRadiusSelect: jest.fn(),
  onEnterRoute: jest.fn(),
  onClosePopover: jest.fn(),
} as const

describe('MapMobileTopOverlay — ряд в одну строку', () => {
  const platform = Platform.OS
  beforeEach(() => {
    Platform.OS = 'web'
  })
  afterEach(() => {
    Platform.OS = platform
    cleanup()
  })

  it('сводка радиуса не занимает ярус под рядом: бейдж на ◎, сводка в её имени', async () => {
    const { queryByTestId, getByTestId } = await render(<MapMobileTopOverlay {...(baseProps as any)} />)

    expect(queryByTestId('map-radius-summary')).toBeNull()
    const radius = getByTestId('map-mobile-radius-button')
    expect(within(radius).getByText('200')).toBeTruthy()
    expect(radius.props.accessibilityLabel).toContain(summary)
  })

  it('поповер радиуса несёт сводку: нажатие закрывает его и открывает выбор старта', async () => {
    const state = useMapPanelStore.getState()
    const onClosePopover = jest.fn()
    try {
      const { getByTestId } = await render(
        <MapMobileTopOverlay {...(baseProps as any)} activePopover="radius" onClosePopover={onClosePopover} />,
      )
      const popover = within(getByTestId('map-mobile-radius-popover'))
      await fireEvent.press(popover.getByTestId('map-radius-summary'))

      expect(onClosePopover).toHaveBeenCalledTimes(1)
      expect(useMapPanelStore.getState()).toMatchObject({ pendingDepartureOriginEditor: true })
    } finally {
      useMapPanelStore.setState(state)
    }
  })

  it('гео-баннер встаёт сразу под ряд кнопок — без сдвига на сводку радиуса', () => {
    const offsets = getMapTopStackOffsets({
      topInset: 0,
      filterChipsVisible: false,
      offlineIndicatorVisible: false,
      routeRowVisible: false,
    })
    expect(offsets.geoBannerStackOffset).toBe(0)
    expect(offsets.locationQualityStackOffset).toBe(0)
  })
})
