import type { Root } from 'react-dom/client'
import type { ImportedPoint } from '@/types/userPoints'

// Both real popup components, navigation sheet and RNW keyboard handlers.
let act: typeof import('react').act
let h: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let UserPoint: typeof import('@/components/UserPoints/UserPointPopupContent.web').UserPointPopupContent
let EditorPoint: typeof import('@/components/travel/WebMapMarkerPopup').default
let details: typeof import('@/components/UserPoints/userPointDetailsStore').userPointDetailsStore
let colors: import('@/hooks/useTheme').ThemedColors
const open = jest.fn()
const toast = jest.fn()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  jest.doMock('expo-linear-gradient', () => ({ LinearGradient: require('react-native').View }))
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, isIOSSafariUserAgent: () => false, default: () => null }))
  jest.doMock('@/components/places/PlaceRatingSection', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/travel/RelatedTravelActionStack', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/components/UserPoints/useDriveInfoQuery', () => ({ useDriveInfoQuery: () => null }))
  jest.doMock('@/api/userPoints', () => ({ userPointsApi: { getPointsByIds: async () => [] } }))
  jest.doMock('@/utils/externalLinks', () => ({ openExternalUrlInNewTab: open }))
  jest.doMock('@/utils/toast', () => ({ showToast: toast }))
  ;({ act, createElement: h } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  colors = require('@/constants/designSystem').getThemedColors(false)
  UserPoint = require('@/components/UserPoints/UserPointPopupContent.web').UserPointPopupContent
  EditorPoint = require('@/components/travel/WebMapMarkerPopup').default
  details = require('@/components/UserPoints/userPointDetailsStore').userPointDetailsStore
})

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  open.mockReset().mockResolvedValue(false)
  toast.mockReset()
  details.setOwner('owner')
  details.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  details.clear()
})

async function press(node: HTMLElement, key: string) {
  expect(node.tabIndex).toBe(0)
  node.focus()
  expect(document.activeElement).toBe(node)
  await act(async () => {
    for (const type of ['keydown', 'keyup']) {
      const unhandled = node.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }))
      // jsdom does not dispatch the implicit Enter click of a native button.
      if (unhandled && type === 'keydown' && key === 'Enter' && node instanceof HTMLButtonElement) node.click()
    }
  })
}

// jsdom supplies no default Tab movement. Advance one real DOM stop (including
// RNW's focus brackets) and let the actual modal decide where focus lands.
async function tab(shiftKey = false) {
  await act(async () => {
    const current = document.activeElement as HTMLElement
    if (!current.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))) return
    const order = Array.from(document.querySelectorAll<HTMLElement>('[tabindex],button,a[href]'))
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[hidden],[inert]'))
    order[order.indexOf(current) + (shiftKey ? -1 : 1)]?.focus()
    document.activeElement?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', shiftKey, bubbles: true }))
  })
}

it.each(['user', 'editor'])('%s popup preserves focus and uses current coordinates after data changes (#5082)', async source => {
  const close = jest.fn()
  const pin = { id: 700, latitude: 0, longitude: 19.3, color: 'blue', status: 'planning' }
  const editor = (lat: number) => h(EditorPoint, {
    marker: { lat, lng: 19.3, address: 'Park' }, markerIndex: 0,
    colors, categoryTravelAddress: [], onEdit: jest.fn(), onRemove: jest.fn(), onClose: close,
  })
  await act(async () => root.render(source === 'user'
    ? h(UserPoint, { point: pin as ImportedPoint, colors, isCompactPopup: false, onClose: close })
    : editor(52)))
  const opener = container.querySelector<HTMLElement>('[aria-label="Открыть способы навигации"]')!
  await press(opener, 'Enter')
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
  expect(dialog()?.contains(document.activeElement)).toBe(true)
  const first = document.activeElement
  const rows = dialog()!.querySelectorAll('button')
  await tab(true)
  expect(document.activeElement).toBe(rows[rows.length - 1])
  await tab()
  expect(document.activeElement).toBe(first)
  await press(document.activeElement as HTMLElement, 'Escape')
  expect(dialog()).toBeNull()
  expect(document.activeElement).toBe(opener)
  expect(open).not.toHaveBeenCalled()

  await press(opener, 'Enter')
  await act(async () => {
    // Hydration supplies the name. The map pin owns the coordinates even
    // when an older details response has a different latitude.
    if (source === 'user') details.upsert({ ...pin, latitude: 53, name: 'Park', source: 'osm' } as ImportedPoint)
    else root.render(editor(0))
  })
  const google = dialog()!.querySelector<HTMLElement>('[aria-label="Google Maps"]')!
  await tab()
  expect(document.activeElement).toBe(google)
  await press(google, 'Enter')
  const { buildGoogleMapsUrl } = require('@/components/MapPage/Map/mapLinks')
  expect(open).toHaveBeenCalledTimes(1)
  expect(open).toHaveBeenCalledWith(buildGoogleMapsUrl('0.000000, 19.300000'))
  expect(toast).toHaveBeenCalledTimes(1)
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text1: 'Не удалось открыть Google Maps' }))
  expect(dialog()).toBeNull()
  open.mockResolvedValue(true)
  await press(opener, 'Enter')
  await press(dialog()!.querySelector<HTMLElement>('[aria-label="Organic Maps"]')!, 'Enter')
  expect(open).toHaveBeenLastCalledWith('https://omaps.app/map?v=1&ll=0,19.3&n=Park')
  expect(open).toHaveBeenCalledTimes(2)
  expect(toast).toHaveBeenCalledTimes(1)
  expect(close).not.toHaveBeenCalled()
})
