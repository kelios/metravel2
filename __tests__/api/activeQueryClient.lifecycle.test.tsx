import React, { StrictMode, useEffect } from 'react'
import { render } from '@testing-library/react-native'
import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { Platform } from 'react-native'
import { getActiveQueryClient, registerActiveQueryClient, setActiveQueryClient } from '@/api/activeQueryClient'
import { TransitionPersistQueryClientProvider } from '@/components/layout/TransitionPersistQueryClientProvider'

jest.mock('@tanstack/react-query-persist-client', () => ({
  persistQueryClientRestore: async () => {},
  persistQueryClientSubscribe: () => () => {},
}))

const providerOptions = { persister: {
  persistClient: async () => {}, restoreClient: async () => undefined, removeClient: async () => {},
} }
const originalOS = Platform.OS

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true })
  setActiveQueryClient(null)
})

it('disposes by registration not identity; stale cleanup cannot remove current provider', () => {
  const a = new QueryClient(), b = new QueryClient()
  const disposeA = registerActiveQueryClient(a)
  const disposeB = registerActiveQueryClient(b)
  disposeA()
  expect(getActiveQueryClient()).toBe(b)
  const disposeB2 = registerActiveQueryClient(b)
  disposeB()
  expect(getActiveQueryClient()).toBe(b)
  disposeB2()
  expect(getActiveQueryClient()).toBeNull()
})

it('publishes the committed client before passive auth boot; no publish on constructing an abandoned provider', async () => {
  const a = new QueryClient(), b = new QueryClient()
  const fetchProfile = jest.fn(async () => ({ name: 'synthetic' }))
  const seen: Array<QueryClient | null> = []
  const tasks: Promise<unknown>[] = []
  const options = { queryKey: ['profile', 'synthetic'], queryFn: fetchProfile, staleTime: 60_000 }
  function Probe() {
    const client = useQueryClient()
    useEffect(() => {
      seen.push(getActiveQueryClient())
      // Same cache as hook and imperative auth boot; identical network work dedupes.
      tasks.push(client.fetchQuery(options), getActiveQueryClient()!.fetchQuery(options))
    }, [client])
    return null
  }
  const abandoned = <TransitionPersistQueryClientProvider client={a} persistOptions={providerOptions}>{null}</TransitionPersistQueryClientProvider>
  expect(abandoned.props.client).toBe(a)
  expect(getActiveQueryClient()).toBeNull()
  const tree = await render(<StrictMode><TransitionPersistQueryClientProvider client={b} persistOptions={providerOptions}><Probe /></TransitionPersistQueryClientProvider></StrictMode>)
  await Promise.all(tasks)
  expect(seen.length).toBeGreaterThan(0)
  expect(seen.every(client => client === b)).toBe(true)
  expect(fetchProfile).toHaveBeenCalledTimes(1)
  await tree.unmount()
  expect(getActiveQueryClient()).toBeNull()
})
