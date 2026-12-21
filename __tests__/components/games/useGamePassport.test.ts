import { renderHook } from '@testing-library/react-native'

import { coloringSheetActivities } from '@/components/games/gameActivity'
import { useGamePassport } from '@/components/games/passport/useGamePassport'
import { useGameActivity, useGameCatalog } from '@/components/games/useGameActivities'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useGameProgressStore } from '@/stores/gameProgressStore'

jest.mock('@tanstack/react-query', () => ({ useQueries: () => [] }))
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: jest.fn() }))
jest.mock('@/components/games/useGameProgressOwner', () => ({ useGameProgressOwner: () => 'guest' }))
jest.mock('@/components/games/useGameActivities', () => ({ useGameCatalog: jest.fn(), useGameActivity: jest.fn() }))

const [legacy, mir] = coloringSheetActivities([
  { id: 'nesvizh', travelId: 7, placeTitle: 'Несвиж', previewUrl: '/n.webp', pdfUrl: '/n.pdf' },
  { id: 'mir', travelId: 8, placeTitle: 'Мир', previewUrl: '/m.webp', pdfUrl: '/m.pdf' },
])
const published = { ...mir, origin: 'api' as const }

beforeEach(() => {
  jest.mocked(useNetworkStatus).mockReturnValue({ isConnected: true, isInternetReachable: true, type: 'unknown' })
  useGameProgressStore.setState({ byOwner: {} })
  jest.mocked(useGameCatalog).mockReturnValue({
    data: [legacy, { ...published, bindings: null }], complete: true, isPending: false, isError: false, refetch: jest.fn(),
  })
})

it('does not send an early click to the print catalogue before the sheet has been verified', async () => {
  jest.mocked(useGameActivity).mockReturnValue({ data: undefined, isFetching: true } as ReturnType<typeof useGameActivity>)
  const { result } = await renderHook(useGamePassport)
  expect(result.current?.firstHref).toBeNull()
})

it('does not wait for a paused catalogue offline', async () => {
  jest.mocked(useNetworkStatus).mockReturnValue({ isConnected: false, isInternetReachable: false, type: 'unknown' })
  jest.mocked(useGameCatalog).mockReturnValue({
    data: undefined, complete: false, isPending: true, isError: false, refetch: jest.fn(),
  })
  jest.mocked(useGameActivity).mockReturnValue({ data: undefined, isFetching: false } as ReturnType<typeof useGameActivity>)
  const { result } = await renderHook(useGamePassport)
  expect(result.current?.firstHref).toBe('/games/print')
})

it('prefers a published sheet with a known binding over an unverified collection in the list', async () => {
  jest.mocked(useGameCatalog).mockReturnValue({
    data: [{ ...published, id: 'book', legacyId: 'book', bindings: null }, published],
    complete: true, isPending: false, isError: false, refetch: jest.fn(),
  })
  jest.mocked(useGameActivity).mockReturnValue({ data: published, isFetching: false } as ReturnType<typeof useGameActivity>)
  await renderHook(useGamePassport)
  expect(useGameActivity).toHaveBeenLastCalledWith(published.id)
})

it('offers a published sheet with a verified stamp binding before a manifest-only address', async () => {
  jest.mocked(useGameActivity).mockReturnValue({ data: published, isFetching: false } as ReturnType<typeof useGameActivity>)
  const { result } = await renderHook(useGamePassport)
  expect(useGameActivity).toHaveBeenCalledWith(published.id)
  expect(result.current?.firstHref).toBe('/games/raskraska-mir')
})

it('keeps a bound manifest sheet available when the published sheet cannot earn a stamp', async () => {
  jest.mocked(useGameActivity).mockReturnValue({
    data: { ...published, bindings: [] }, isFetching: false,
  } as ReturnType<typeof useGameActivity>)
  const { result } = await renderHook(useGamePassport)
  expect(result.current?.firstHref).toBe('/games/raskraska-nesvizh')
})
