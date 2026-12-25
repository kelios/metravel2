import React from 'react'
import { Platform } from 'react-native'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ListTravel from '@/components/listTravel/ListTravelBase'
import { fetchTravelFacets, fetchTravels } from '@/api/travelListQueries'
import { i18n } from '@/i18n'
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'

let mockInitialSearch = 'Kraków z psem'

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({ search: mockInitialSearch }),
  usePathname: () => '/search',
  useRoute: () => ({ name: 'search', params: {} }),
}))
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, authReady: true, isSuperuser: false, userId: null }),
}))
jest.mock('@/api/travelListQueries', () => ({ fetchTravelFacets: jest.fn(), fetchTravels: jest.fn() }))
jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn(async () => ({ quick_filters: [{ id: 'with_dog', where: { companions: [42] } }] })),
}))
jest.mock('@/components/listTravel/parts/ListTravelLayout', () => {
  const { Pressable, Text } = require('react-native') as typeof import('react-native')
  return ({ rightColumn }: { rightColumn: import('@/components/listTravel/RightColumn').RightColumnProps }) => {
    const action = rightColumn.getEmptyStateMessage?.secondaryAction
    return <>
      <Text testID="current-search">{rightColumn.search}</Text>
      {action && <Pressable onPress={action.onPress} accessibilityRole="button"><Text>{action.label}</Text></Pressable>}
    </>
  }
})
jest.mock('@/components/listTravel/hooks/useSearchAlsoFound', () => ({ useSearchAlsoFound: () => null }))

const originalPlatform = Platform.OS
const actionName = 'Szukaj „Kraków” z filtrem „Z psem”'

async function mount() {
  // A failed optional probe must explicitly opt out of the application's retry defaults.
  const client = new QueryClient({ defaultOptions: { queries: { retry: 2, retryDelay: 0 } } })
  const view = await render(<QueryClientProvider client={client}><ListTravel /></QueryClientProvider>)
  return { client, view }
}

beforeEach(async () => {
  jest.clearAllMocks()
  Platform.OS = 'web'
  mockInitialSearch = 'Kraków z psem'
  // The AuthContext fixture is already a verified guest. Match the real store
  // consumed by the lexical-proof scope instead of leaving boot unresolved.
  resetAuthStoreForTests()
  useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
  await i18n.changeLanguage('pl')
  jest.mocked(fetchTravels).mockResolvedValue({ data: [], total: 0 })
  jest.mocked(fetchTravelFacets).mockResolvedValue({ facets: {}, total: 0 })
})
afterEach(async () => {
  Platform.OS = originalPlatform
  resetAuthStoreForTests()
  await i18n.changeLanguage('ru')
})

it('preserves the original search until the available suggestion is explicitly selected', async () => {
  let finishProbe!: (result: Awaited<ReturnType<typeof fetchTravelFacets>>) => void
  const probe = new Promise<Awaited<ReturnType<typeof fetchTravelFacets>>>((resolve) => { finishProbe = resolve })
  jest.mocked(fetchTravelFacets).mockImplementation((query) => query === 'Kraków' ? probe : Promise.resolve({ facets: {}, total: 0 }))
  const { view } = await mount()
  await waitFor(() => expect(fetchTravelFacets).toHaveBeenCalledWith(
    'Kraków', expect.objectContaining({ companions: [42] }), expect.anything(),
  ))
  expect(view.queryByText(actionName)).toBeNull()
  expect(view.getByTestId('current-search')).toHaveTextContent('Kraków z psem')
  await act(async () => finishProbe({ facets: {}, total: 7 }))
  const action = await view.findByText(actionName)
  expect(fetchTravels).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'Kraków', expect.anything(), expect.anything())
  await fireEvent.press(action)
  await waitFor(() => expect(fetchTravels).toHaveBeenCalledWith(
    expect.anything(), expect.anything(), 'Kraków', expect.objectContaining({ companions: [42] }), expect.anything(),
  ))
  expect(view.getByTestId('current-search')).toHaveTextContent(/^Kraków$/)
  expect(fetchTravels).not.toHaveBeenCalledWith(
    expect.anything(), expect.anything(), 'Kraków z psem', expect.objectContaining({ companions: [42] }), expect.anything(),
  )
})

it('does not offer a rewrite when the filtered city search has no confirmed results', async () => {
  const { view } = await mount()
  await waitFor(() => expect(fetchTravelFacets).toHaveBeenCalledWith(
    'Kraków', expect.objectContaining({ companions: [42] }), expect.anything(),
  ))
  expect(view.queryByText(actionName)).toBeNull()
  expect(view.getByTestId('current-search')).toHaveTextContent('Kraków z psem')
})

it('does not retry the optional probe after a network error or change the search', async () => {
  jest.mocked(fetchTravelFacets).mockImplementation((query) => query === 'Kraków'
    ? Promise.reject(new Error('offline'))
    : Promise.resolve({ facets: {}, total: 0 }))
  const { client, view } = await mount()
  await waitFor(() => {
    expect(client.getQueryCache().getAll().some(({ state }) =>
      state.status === 'error' && state.fetchStatus === 'idle')).toBe(true)
  })
  expect(jest.mocked(fetchTravelFacets).mock.calls.filter(([query]) => query === 'Kraków')).toHaveLength(1)
  expect(view.queryByText(actionName)).toBeNull()
  expect(view.getByTestId('current-search')).toHaveTextContent('Kraków z psem')
})
