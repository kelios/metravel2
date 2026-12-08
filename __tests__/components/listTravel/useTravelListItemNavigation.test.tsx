import React, { type PropsWithChildren } from 'react'
import { Platform } from 'react-native'
import { renderHook } from '@testing-library/react-native'
import { SearchCatalogPageContext } from '@/components/listTravel/searchCatalogPageContext'
import { useTravelListItemNavigation } from '@/components/listTravel/useTravelListItemNavigation'

jest.mock('expo-router', () => ({ usePathname: () => '/search', router: { push: jest.fn() } }))

const originalPlatform = Platform.OS
const numbered = ({ children }: PropsWithChildren) => (
  <SearchCatalogPageContext.Provider value={{ page: 2, footer: null, dismiss: jest.fn() }}>
    {children}
  </SearchCatalogPageContext.Provider>
)
const props = {
  travelUrl: '/travels/route',
  resultsReturnPath: '/search?page=2',
  isMetravel: false,
  selectable: false,
}

beforeEach(() => { Platform.OS = 'web' })
afterEach(() => { Platform.OS = originalPlatform })

it('uses a document link only for a public article from the matching validated search window', async () => {
  const { result } = await renderHook(() => useTravelListItemNavigation(props), { wrapper: numbered })
  expect(result.current.usesDocumentNavigation).toBe(true)
  expect(result.current.navigationUrl).toBe('/travels/route?returnTo=%2Fsearch%3Fpage%3D2')
})

it.each([
  { resultsReturnPath: '/search?countries=3' },
  { resultsReturnPath: '/search?page=3' },
  { travelUrl: '/travel/13' },
  { selectable: true },
  { isMetravel: true },
])('preserves ordinary navigation for %p', async (override) => {
  const { result } = await renderHook(() => useTravelListItemNavigation({ ...props, ...override }), { wrapper: numbered })
  expect(result.current.usesDocumentNavigation).toBe(false)
})

it('does not trust a numbered address without the validated web document context', async () => {
  const { result } = await renderHook(() => useTravelListItemNavigation(props))
  expect(result.current.usesDocumentNavigation).toBe(false)
  Platform.OS = 'ios'
  const native = await renderHook(() => useTravelListItemNavigation(props), { wrapper: numbered })
  expect(native.result.current.usesDocumentNavigation).toBe(false)
})
