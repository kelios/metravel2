import { fireEvent, within } from '@testing-library/dom'
import '@testing-library/jest-dom'
import type { ViewInstance } from 'react-native'

let act: typeof import('react').act
let useRef: typeof import('react').useRef
let useState: typeof import('react').useState
let createRoot: typeof import('react-dom/client').createRoot
let TravelNavigatorMenu: typeof import('@/components/travel/details/TravelNavigatorMenu').default
let CardActionPressable: typeof import('@/components/ui/CardActionPressable').default
let openExternalUrlInNewTab: jest.Mock

jest.mock('@expo/vector-icons/Feather', () => () => null)
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ surface: '#ffffff', text: '#202020', boxShadows: { modal: 'none' } }),
}))
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn() }))
jest.mock('@/utils/externalLinks', () => ({ openExternalUrlInNewTab: jest.fn(async () => true) }))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/components/ui/MenuOverlay', () => jest.requireActual('@/components/ui/MenuOverlay.web'))
  ;({ act, useRef, useState } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ default: TravelNavigatorMenu } = require('@/components/travel/details/TravelNavigatorMenu'))
  ;({ default: CardActionPressable } = require('@/components/ui/CardActionPressable'))
  ;({ openExternalUrlInNewTab } = require('@/utils/externalLinks'))
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  openExternalUrlInNewTab.mockClear()
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

function NavigationActions({ walking = false, many = false, download }: { walking?: boolean; many?: boolean; download?: () => void }) {
  const [visible, setVisible] = useState(false)
  const trigger = useRef<ViewInstance>(null)
  return (
    <>
      <CardActionPressable
        ref={trigger}
        aria-haspopup="menu"
        aria-controls={visible ? 'navigator' : undefined}
        accessibilityState={{ expanded: visible }}
        accessibilityLabel="Navigator"
        onPress={() => setVisible(true)}
      >
        <span>Navigator</span>
      </CardActionPressable>
      <button>Next action</button>
      <TravelNavigatorMenu
        visible={visible}
        menuId="navigator"
        returnFocusRef={trigger}
        onClose={() => setVisible(false)}
        variant="dropdown"
        googleRouteMode={walking ? 'walking' : 'driving'}
        waypoints={many ? Array.from({ length: 15 }, (_, i) => ({ coordinates: [23 + i / 100, 52] as [number, number] })) : [{ coordinates: [23.68, 52.1] }, { coordinates: [23.66, 52.08] }]}
        onDownloadFullGpx={download}
      />
    </>
  )
}

const press = async (target: HTMLElement, key: string, extra: { shiftKey?: boolean } = {}) => {
  let allowed = true
  await act(async () => {
    allowed = fireEvent.keyDown(target, { key, ...extra })
    fireEvent.keyUp(target, { key, ...extra })
    // JSDOM does not produce the browser's default click for Enter on a button.
    if (allowed && key === 'Enter' && target instanceof HTMLButtonElement) fireEvent.click(target)
  })
  return allowed
}

it('opens with Enter, roves focus, restores the trigger on Escape, and leaves Tab to the browser', async () => {
  await act(async () => root.render(<NavigationActions />))
  const screen = within(document.body)
  const trigger = screen.getByRole('button', { name: 'Navigator' })
  trigger.focus()
  await press(trigger, 'Enter')
  const menu = screen.getByRole('menu')
  expect(trigger).toHaveAttribute('aria-controls', menu.id)
  expect(trigger).toHaveAttribute('aria-expanded', 'true')

  const items = within(menu).getAllByRole('menuitem')
  expect(items[0]).toHaveFocus()
  expect(items.map((item) => item.tabIndex)).toEqual([0, -1, -1, -1])
  await press(items[0], 'ArrowDown')
  expect(items[1]).toHaveFocus()
  await press(items[1], 'ArrowUp')
  expect(items[0]).toHaveFocus()
  await press(items[0], 'ArrowUp')
  expect(items[3]).toHaveFocus()
  expect(openExternalUrlInNewTab).not.toHaveBeenCalled()

  await press(items[3], 'Escape')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await press(trigger, 'Enter')
  const firstItem = screen.getAllByRole('menuitem')[0]
  expect(firstItem).toHaveFocus()
  expect(await press(firstItem, 'Tab')).toBe(true)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  // JSDOM has no native sequential focus navigation. The browser can continue
  // from this anchor because the Tab event's default action was left intact.
  expect(trigger).toHaveFocus()
})

it.each([' ', 'Enter'])('opens the focused provider exactly once with %p', async (key) => {
  await act(async () => root.render(<NavigationActions />))
  const screen = within(document.body)
  const trigger = screen.getByRole('button', { name: 'Navigator' })
  await press(trigger, 'Enter')
  await press(screen.getAllByRole('menuitem')[0], key)
  expect(openExternalUrlInNewTab).toHaveBeenCalledTimes(1)
  expect(openExternalUrlInNewTab.mock.calls[0][0]).toContain('google.com/maps')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
})

it.each([
  ['google', 'travelmode', 'walking'],
  ['yandex', 'rtt', 'pd'],
  ['apple', 'dirflg', 'w'],
  ['osmand', 'profile', 'pedestrian'],
])('opens the actual %s provider with walking mode', async (provider, key, expected) => {
  await act(async () => root.render(<NavigationActions walking />))
  const screen = within(document.body)
  await press(screen.getByRole('button', { name: 'Navigator' }), 'Enter')
  const item = screen.getByTestId(`travel-navigator-${provider}`)
  await act(async () => { fireEvent.click(item) })
  expect(openExternalUrlInNewTab).toHaveBeenCalledTimes(1)
  expect(new URL(openExternalUrlInNewTab.mock.calls[0][0]).searchParams.get(key)).toBe(expected)
})


it('warns before opening a lossy link and lets the user choose the complete GPX instead (#4824)', async () => {
  const download = jest.fn()
  await act(async () => root.render(<NavigationActions many download={download} />))
  const screen = within(document.body)
  const trigger = screen.getByRole('button', { name: 'Navigator' })
  await press(trigger, 'Enter')
  const google = screen.getByTestId('travel-navigator-google')
  const apple = screen.getByTestId('travel-navigator-apple')
  expect(google).toHaveTextContent('Google Maps · ссылка пропускает остановки: 4')
  expect(apple).toHaveTextContent('Apple Maps · ссылка пропускает остановки: 13')
  expect(google).toHaveAttribute('aria-label', expect.stringContaining('4'))
  expect(screen.getByText('Навигатор может пропустить и другие остановки, особенно в мобильном браузере.')).toBeTruthy()
  expect(openExternalUrlInNewTab).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByTestId('travel-navigator-full-gpx')))
  expect(download).toHaveBeenCalledTimes(1)
  expect(openExternalUrlInNewTab).not.toHaveBeenCalled()
  await press(trigger, 'Enter')
  await act(async () => fireEvent.click(screen.getByTestId('travel-navigator-google')))
  expect(openExternalUrlInNewTab).toHaveBeenCalledTimes(1)
  expect(new URL(openExternalUrlInNewTab.mock.calls[0][0]).searchParams.get('waypoints')?.split('|')).toHaveLength(9)
})
