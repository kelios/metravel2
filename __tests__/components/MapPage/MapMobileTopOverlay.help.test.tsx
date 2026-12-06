/**
 * #2251 (MAP-ONBOARDING-PHONE-ENTRY-001) — the phone layout lost its entry to
 * the map tour when the sheet toolbar was rebuilt (`1b1484a54`): the only
 * caller of `restartMapOnboarding()` was the desktop header. The entry now lives
 * in the «Слои и настройки карты» card of the top overlay: a labelled row with
 * its own ≥44 box (no hitSlop over the map, #2236) that closes the card and
 * starts the tour.
 */
import { cleanup, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'

import { MapMobileTopOverlay } from '@/components/MapPage/MapMobile/MapMobileTopOverlay'
import { restartMapOnboarding } from '@/components/MapPage/MapOnboarding'
import { getThemedColors } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'

// A glyph is visual content; its mock must not add the icon identifier to the button name.
jest.mock('@expo/vector-icons/Feather', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: ({ name, ...props }: any) => React.createElement(View, {
      ...props,
      testID: `feather-${name}`,
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    }),
  }
})

jest.mock('@/components/MapPage/MapOnboarding', () => ({
  __esModule: true,
  restartMapOnboarding: jest.fn(),
}))

const colors = getThemedColors(false) as any

const baseProps = {
  colors,
  topInset: 24,
  radiusBadge: '50',
  onToggleRadius: jest.fn(),
  onToggleLayers: jest.fn(),
  onOpenFilters: jest.fn(),
  onCenterOnUser: jest.fn(),
  onShowAllPlaces: jest.fn(),
  onOpenList: jest.fn(),
  listBadge: '246',
  radiusOptions: [{ id: '50', name: '50 км' }],
  radiusValue: '50',
  onRadiusSelect: jest.fn(),
  onEnterRoute: jest.fn(),
} as const

afterEach(cleanup)

describe('MapMobileTopOverlay — вход в подсказки по карте (#2251)', () => {
  it('в карточке «Слои и настройки карты» есть вход в тур: подпись, 44, без hitSlop', async () => {
    const onClosePopover = jest.fn()
    const { getByTestId, getByRole } = await render(
      <MapMobileTopOverlay
        {...(baseProps as any)}
        activePopover="layers"
        onClosePopover={onClosePopover}
      />,
    )

    const label = i18nT('map:components.MapPage.MapPanelHeader.pokazat_podskazki_po_karte_5d9bc7dd')
    const entry = getByTestId('map-mobile-help-button')
    expect(getByRole('button', { name: label })).toBe(entry)
    expect(entry.props.hitSlop).toBeUndefined()
    const style = StyleSheet.flatten(
      typeof entry.props.style === 'function' ? entry.props.style({ pressed: false }) : entry.props.style,
    )
    expect(style.minHeight).toBeGreaterThanOrEqual(44)

    ;(restartMapOnboarding as jest.Mock).mockClear()
    await fireEvent.press(entry)

    // The card closes first: the tour is the only overlay.
    expect(onClosePopover).toHaveBeenCalledTimes(1)
    expect(restartMapOnboarding).toHaveBeenCalledTimes(1)
    expect(onClosePopover.mock.invocationCallOrder[0]).toBeLessThan(
      (restartMapOnboarding as jest.Mock).mock.invocationCallOrder[0],
    )
  })

  it('без открытой карточки входа нет: ряд тулбара не растёт', async () => {
    const { queryByTestId } = await render(
      <MapMobileTopOverlay {...(baseProps as any)} activePopover={null} onClosePopover={jest.fn()} />,
    )

    expect(queryByTestId('map-mobile-help-button')).toBeNull()
  })
})

it('holds the mobile route summary and transport controls while the sheet has an address draft', async () => {
  const onToggleTransport = jest.fn()
  const routeOverlay = {
    ...baseProps,
    activePopover: 'transport',
    onClosePopover: jest.fn(),
    mode: 'route',
    routeDistance: 3400,
    routeDuration: 1200,
    routePointCount: 2,
    onToggleTransport,
    onTransportSelect: jest.fn(),
  } as const
  const view = await render(<MapMobileTopOverlay {...routeOverlay} />)
  expect(view.getByTestId('map-mobile-route-summary')).toBeTruthy()
  expect(view.getByTestId('map-mobile-transport-button')).not.toBeDisabled()

  await view.rerender(<MapMobileTopOverlay {...routeOverlay} routeAddressDraftVisible />)
  expect(view.queryByTestId('map-mobile-route-summary')).toBeNull()
  expect(view.getByTestId('map-mobile-transport-button')).toBeDisabled()
  await fireEvent.press(view.getByTestId('map-mobile-transport-button'))
  expect(onToggleTransport).not.toHaveBeenCalled()

  await view.rerender(<MapMobileTopOverlay {...routeOverlay} />)
  expect(view.getByTestId('map-mobile-route-summary')).toBeTruthy()
  expect(view.getByTestId('map-mobile-transport-button')).not.toBeDisabled()
})
