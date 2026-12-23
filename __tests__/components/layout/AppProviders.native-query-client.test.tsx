import React, { StrictMode, Suspense, useEffect } from 'react'
import { render } from '@testing-library/react-native'
import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { Text } from 'react-native'
import { getActiveQueryClient, setActiveQueryClient } from '@/api/activeQueryClient'
import AppProviders from '@/components/layout/AppProviders.native'

let mockLocaleReady = false
const mockAuthBoot = jest.fn()
const mockFetchProfile = jest.fn(async () => ({ name: 'synthetic native' }))
const mockTasks: Promise<unknown>[] = []
const mockProfileOptions = { queryKey: ['profile', 'native-fixture'], queryFn: mockFetchProfile, staleTime: 60_000 }

jest.mock('@tanstack/react-query-persist-client', () => ({
  PersistQueryClientProvider: ({ client, children }: React.PropsWithChildren<{ client: QueryClient }>) => {
    const { QueryClientProvider } = jest.requireActual('@tanstack/react-query')
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  },
}))
jest.mock('@/i18n/LocaleProvider', () => ({ LocaleProvider: ({ children }: React.PropsWithChildren) => mockLocaleReady ? children : null }))
jest.mock('@/components/ui/ThemedPaperProvider', () => ({ __esModule: true, default: ({ children }: React.PropsWithChildren) => children }))
jest.mock('@/utils/queryPersist', () => ({ queryPersistenceOptions: {} }))
jest.mock('@/context/FavoritesProvider', () => ({ FavoritesProvider: ({ children }: React.PropsWithChildren) => children }))
jest.mock('@/context/AuthContext', () => ({
  AuthProvider: ({ children }: React.PropsWithChildren) => {
    const { useEffect } = jest.requireActual('react')
    const { useQueryClient } = jest.requireActual('@tanstack/react-query')
    const { getActiveQueryClient } = jest.requireActual('@/api/activeQueryClient')
    const client: QueryClient = useQueryClient()
    useEffect(() => {
      const registered = getActiveQueryClient()
      mockAuthBoot(registered)
      if (registered) mockTasks.push(registered.fetchQuery(mockProfileOptions))
    }, [client, getActiveQueryClient])
    return children
  },
}))

beforeEach(() => {
  jest.clearAllMocks()
  mockLocaleReady = false
  mockTasks.splice(0)
  setActiveQueryClient(null)
})
afterEach(() => setActiveQueryClient(null))

function ProfileConsumer() {
  const client = useQueryClient()
  useEffect(() => { mockTasks.push(client.fetchQuery(mockProfileOptions)) }, [client])
  return null
}

it('native locale gate and real committed provider control registration, before auth boot', async () => {
  const client = new QueryClient()
  const content = () => <StrictMode><AppProviders queryClient={client}><ProfileConsumer /></AppProviders></StrictMode>
  const view = await render(content())
  expect(getActiveQueryClient()).toBeNull()
  expect(mockAuthBoot).not.toHaveBeenCalled()
  mockLocaleReady = true
  await view.rerender(content())
  await Promise.all(mockTasks)
  expect(getActiveQueryClient()).toBe(client)
  expect(mockAuthBoot).toHaveBeenCalledWith(client)
  expect(mockAuthBoot.mock.calls.every(([registered]) => registered === client)).toBe(true)
  expect(mockFetchProfile).toHaveBeenCalledTimes(1)
  await view.unmount()
  expect(getActiveQueryClient()).toBeNull()
})

it('an actually suspended native initial render does not publish an uncommitted client', async () => {
  mockLocaleReady = true
  const pending = new Promise<never>(() => {})
  function Suspended(): never { throw pending }
  const client = new QueryClient()
  const view = await render(<Suspense fallback={<Text>waiting</Text>}><AppProviders queryClient={client}><Suspended /></AppProviders></Suspense>)
  expect(view.getByText('waiting')).toBeTruthy()
  expect(getActiveQueryClient()).toBeNull()
  expect(mockAuthBoot).not.toHaveBeenCalled()
  await view.unmount()
})
