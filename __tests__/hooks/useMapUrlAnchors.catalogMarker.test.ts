import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useAuthStore } from '@/stores/authStore'
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition'
import { Platform } from 'react-native'
import { fetchPublicCatalogMarker } from '@/api/places'
import { useMapUrlAnchors } from '@/hooks/map/useMapUrlAnchors'
import { buildPublicCatalogPlaceMapParams } from '@/utils/catalogPlaceNavigation'
import { mapPlacesCatalogResponse } from '@/utils/placesCatalog'

let mockParams: Record<string, string> = {}
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams }))
jest.mock('@/api/places', () => ({ fetchPublicCatalogMarker: jest.fn() }))

const fetchMarker = jest.mocked(fetchPublicCatalogMarker)
const place = mapPlacesCatalogResponse({ results: [{
  id: 2913, title: 'Святые Криницы', address: 'Святые Криницы', lat: 53.42, lng: 29.69,
  primary_source: { point_id: 2913, travel_id: 47, article_url: '/travels/source' },
}] }).places[0]

beforeEach(() => {
  resetAuthTransitionForTests()
  fetchMarker.mockReset()
  useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
  mockParams = {}
  if (Platform.OS === 'web') window.history.replaceState(null, '', '/map')
})

const setParams = (params: Record<string, string>) => {
  mockParams = params
  if (Platform.OS === 'web') window.history.replaceState(null, '', `/map?${new URLSearchParams(params)}`)
}

it('opens the compact marker and leaves an explicitly selected source link complete', async () => {
  const short = buildPublicCatalogPlaceMapParams(place, undefined, true)
  expect(short).toEqual({ placeId: '2913' })
  expect(buildPublicCatalogPlaceMapParams(place)).toMatchObject({ placeId: '2913', lat: '53.42' })
  expect(buildPublicCatalogPlaceMapParams(place, {
    pointId: 2888, travelId: 58, travelUrl: '/travels/other', imageUrl: '/other.webp',
  })).toMatchObject({ lat: '53.42', placeId: '2913', placeSourcePointId: '2888', placeTravelUrl: '/travels/other' })
  setParams(short)
  fetchMarker.mockResolvedValueOnce(place)
  const { result } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(result.current.urlSelectedPlace?.id).toBe('2913'))
  expect(result.current.urlCoordinates).toEqual({ latitude: 53.42, longitude: 29.69 })
  expect(result.current.shouldFocusUrlPlace).toBe(true)
  expect(result.current.urlSelectedPlace?.urlTravel).toBe('/travels/source')
})

it('preserves the canonical grouped UUID from the verified compact marker, not the URL anchor (#4412)', async () => {
  const canonicalUuid = 'ccbf4e73-c59d-518f-92e7-2a234c1ff131'
  const lysaya = mapPlacesCatalogResponse({ results: [{
    id: 14553, place_id: canonicalUuid, title: 'Лысая гора', address: 'Лысая гора', lat: 54.1666751, lng: 27.5317318,
    primary_source: { point_id: 14553, travel_id: 47, article_url: '/travels/source' },
  }] }).places[0]
  setParams({ placeId: '14553', radius: '5', canonicalPlaceId: '00000000-0000-0000-0000-000000000001' })
  fetchMarker.mockResolvedValueOnce(lysaya)
  const { result } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(result.current.urlSelectedPlace?.id).toBe('14553'))
  expect(result.current.urlSelectedPlace?.placeId).toBe(canonicalUuid)
  expect(result.current.initialRadius).toBe('5')
})

it('does not manufacture a canonical place ID from a legacy URL or a numeric point ID (#4412)', async () => {
  setParams({ placeId: '2913', canonicalPlaceId: 'ccbf4e73-c59d-518f-92e7-2a234c1ff131' })
  fetchMarker.mockResolvedValueOnce(place)
  const { result, rerender } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(result.current.urlSelectedPlace?.id).toBe('2913'))
  expect(result.current.urlSelectedPlace?.placeId).toBeUndefined()
  setParams({ placeId: '2913', lat: '53.42', lng: '29.69', placeAddress: 'Легаси', canonicalPlaceId: 'ccbf4e73-c59d-518f-92e7-2a234c1ff131' })
  await rerender()
  expect(result.current.urlSelectedPlace?.placeId).toBeUndefined()
})

it('preserves selected sources and ignores a pending response after entering a complete legacy link', async () => {
  let complete!: (value: typeof place) => void
  fetchMarker.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
  setParams({ placeId: '2913' })
  const { result, rerender } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(fetchMarker).toHaveBeenCalledTimes(1))
  const signal = fetchMarker.mock.calls[0][2]
  setParams({ placeId: '99', lat: '21', lng: '22', placeAddress: 'Legacy address', placeTravelUrl: '/travels/legacy' })
  await rerender()
  await act(async () => { complete(place) })
  expect(signal?.aborted).toBe(true)
  expect(fetchMarker).toHaveBeenCalledTimes(1)
  expect(result.current.urlSelectedPlace).toMatchObject({
    id: '99', address: 'Legacy address', urlTravel: '/travels/legacy',
  })
})

it('replaces a visible alias with the resolved canonical ID in the browser without dropping filters', async () => {
  const prior = Platform.OS
  ;(Platform as { OS: string }).OS = 'web'
  try {
    setParams({ placeId: '2900', radius: '8' })
    fetchMarker.mockResolvedValueOnce(place)
    const { result } = await renderHook(useMapUrlAnchors)
    await waitFor(() => expect(result.current.urlSelectedPlace?.id).toBe('2913'))
    expect(new URL(window.location.href).searchParams.get('placeId')).toBe('2913')
    expect(new URL(window.location.href).searchParams.get('radius')).toBe('8')
    expect(result.current.initialRadius).toBe('8')
  } finally {
    ;(Platform as { OS: string }).OS = prior
    window.history.replaceState(null, '', '/map')
  }
})


it('withdraws an existing marker on logout and rejects the late guest verification after viewer B enters', async () => {
  const a = { ...place, address: 'A prior selection' }
  const b = { ...place, address: 'B fresh selection' }
  let finishGuest!: (marker: typeof place) => void
  fetchMarker.mockResolvedValueOnce(a)
    .mockImplementationOnce(() => new Promise(resolve => { finishGuest = resolve }))
    .mockResolvedValueOnce(b)
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '101' })
  setParams({ placeId: '2913' })
  const { result } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(result.current.urlSelectedPlace?.address).toBe(a.address))

  await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }))
  expect(result.current.urlSelectedPlace).toBeNull()
  await waitFor(() => expect(fetchMarker).toHaveBeenCalledTimes(2))
  const guestSignal = fetchMarker.mock.calls[1][2]

  await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '102' }))
  await waitFor(() => expect(result.current.urlSelectedPlace?.address).toBe(b.address))
  expect(guestSignal?.aborted).toBe(true)
  await act(() => finishGuest(a))
  expect(result.current.urlSelectedPlace?.address).toBe(b.address)
  useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
})

it('cannot commit a late A response after switching to B before any marker was displayed', async () => {
  let finishA!: (marker: typeof place) => void
  const b = { ...place, address: 'B current' }
  fetchMarker
    .mockImplementationOnce(() => new Promise(resolve => { finishA = resolve }))
    .mockResolvedValueOnce(b)
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '101' })
  setParams({ placeId: '2913' })
  const { result } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(fetchMarker).toHaveBeenCalledTimes(1))

  await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '102' }))
  await waitFor(() => expect(result.current.urlSelectedPlace?.address).toBe(b.address))
  expect(fetchMarker.mock.calls[0][2]?.aborted).toBe(true)
  expect(fetchMarker.mock.calls[0][3]).toEqual({ expectedId: '101', acceptHandOff: expect.stringMatching(/^account:101:/) })
  await act(() => finishA({ ...place, address: 'A stale' }))
  expect(result.current.urlSelectedPlace?.address).toBe(b.address)
  await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null }))
})


it('#5357 pauses marker viewer lookup during credential publication without switching to guest or old owner', async () => {
  const a = { ...place, address: 'A before transition' }
  const b = { ...place, address: 'B after publication' }
  fetchMarker.mockResolvedValueOnce(a).mockResolvedValueOnce(b)
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '101' })
  setParams({ placeId: '2913' })
  const { result } = await renderHook(useMapUrlAnchors)
  await waitFor(() => expect(result.current.urlSelectedPlace?.address).toBe(a.address))
  let publication!: NonNullable<ReturnType<typeof beginAuthPublication>>
  await act(() => { publication = beginAuthPublication()! })
  expect(result.current.urlSelectedPlace).toBeNull()
  await act(() => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '102' }))
  expect(fetchMarker).toHaveBeenCalledTimes(1)
  expect(result.current.urlSelectedPlace).toBeNull()
  await act(() => publication.finish(true))
  await waitFor(() => expect(result.current.urlSelectedPlace?.address).toBe(b.address))
  expect(fetchMarker.mock.calls[1][3]).toMatchObject({ expectedId: '102' })
})

it('#4506 valid compact place link claims teaching priority before marker lookup, ordinary/invalid URL does not', async () => {
  let complete!: (value: typeof place) => void
  fetchMarker.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
  setParams({ placeId: '2913' })
  const { result, rerender } = await renderHook(useMapUrlAnchors)
  expect(result.current.hasTargetedPlaceLink).toBe(true)
  expect(result.current.urlSelectedPlace).toBeNull()
  await waitFor(() => expect(fetchMarker).toHaveBeenCalledTimes(1))
  await act(async () => complete(place))
  await waitFor(() => expect(result.current.urlSelectedPlace?.id).toBe('2913'))
  expect(result.current.hasTargetedPlaceLink).toBe(true)
  setParams({ placeId: 'malformed' })
  await rerender()
  expect(result.current.hasTargetedPlaceLink).toBe(false)
  setParams({})
  await rerender()
  expect(result.current.hasTargetedPlaceLink).toBe(false)
})
