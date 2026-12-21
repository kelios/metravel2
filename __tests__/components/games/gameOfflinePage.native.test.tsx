import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { gameQueryKeys } from '@/components/games/gameQueryKeys'
import { useGameActivityPage } from '@/components/games/useGameActivityPage'
import { useWalkCards } from '@/components/games/useGameActivities'
import { parseGameActivityCard } from '@/components/games/gameActivity'
import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import { useOfflineGames } from '@/services/offline/useOfflineGames.native'

const mockRequest = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockRequest(...args) } }))
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockRequest(...args) }))
jest.mock('@/services/offline/packageStore', () => jest.requireActual('@/services/offline/packageStore.ts'))

const deck = {
  ...parseGameActivityCard({ slug: 'walk-test', kind: 'deck', title: 'На прогулке', edition: 1 })!,
  payload: { schemaVersion: 1, cards: [{ title: 'A', body: 'B' }, { title: 'C', body: 'D' }] },
}

const worksheet = parseGameActivityDetail({
  slug: 'worksheet-navigator', kind: 'worksheet', title: 'Navigator', edition: 1,
  content_locale: 'ru', print_locale: 'ru',
  print_url: 'https://metravel.by/travel-games-media/rev/navigator-a4.pdf',
  payload: {
    schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru',
    printVariants: {
      a4: { url: 'https://metravel.by/travel-games-media/rev/navigator-a4.pdf', pageCount: 1 },
      a5: { url: 'https://metravel.by/travel-games-media/rev/navigator-a5.pdf', pageCount: 2 },
    },
  },
  bindings: [{ target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir' }],
})!

it('opens a kit and starts a round offline after a cold start with an empty query cache', async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const online = onlineManager.isOnline()
  await offlineCatalog.save({
    key: 'game:road', type: 'game', sourceId: 'road', route: '/games', title: 'Игры',
    pinned: true, snapshot: { activities: [deck] }, activityIds: [deck.id],
  })
  onlineManager.setOnline(false)
  try {
    const hub = await renderHook(() => useOfflineGames(), { wrapper })
    await waitFor(() => expect(hub.result.current.activities).toEqual([deck]))
    const page = await renderHook(() => useGameActivityPage(deck.id, null), { wrapper })
    await waitFor(() => expect(page.result.current.state.status).toBe('found'))
    const state = page.result.current.state
    if (state.status !== 'found') throw new Error('Missing saved game')
    const round = await renderHook(() => useWalkCards(state.activity), { wrapper })
    await waitFor(() => expect(round.result.current.data).toEqual(deck.payload.cards))
    const missing = await renderHook(() => useGameActivityPage('missing-game', null), { wrapper })
    await waitFor(() => expect(missing.result.current.state.status).toBe('needs_network'))
    expect(mockRequest).not.toHaveBeenCalled()
    await missing.unmount()
    mockRequest.mockImplementation(() => new Promise(() => {}))
    await act(async () => { onlineManager.setOnline(true) })
    expect(page.result.current.state).toEqual({ status: 'found', activity: deck })
    await hub.unmount()
    await page.unmount()
    await round.unmount()
  } finally {
    onlineManager.setOnline(online)
    client.clear()
    await offlineCatalog.remove('game:road')
  }
})

it('ignores a stale native snapshot that contains server-only hunt, bingo or print-only worksheet', async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const online = onlineManager.isOnline()
  const unsupported = [...['hunt', 'bingo'].map(kind => parseGameActivityCard({ slug: kind + '-test', kind, title: kind, edition: 1 })!), worksheet]
  expect(unsupported.map(game => game.kind)).toEqual(['hunt', 'bingo', 'worksheet'])
  const activities = [deck, ...unsupported]
  await offlineCatalog.save({ key: 'game:road', type: 'game', sourceId: 'road', route: '/games', title: 'Игры',
    pinned: true, snapshot: { activities }, activityIds: activities.map(game => game.id) })
  onlineManager.setOnline(false)
  try {
    const hub = await renderHook(() => useOfflineGames(), { wrapper })
    await waitFor(() => expect(hub.result.current.activities).toEqual([deck]))
    for (const activity of unsupported) {
      const page = await renderHook(() => useGameActivityPage(activity.id, null), { wrapper })
      await waitFor(() => expect(page.result.current.state.status).toBe('needs_network'))
      await page.unmount()
    }
    await hub.unmount()
  } finally {
    onlineManager.setOnline(online)
    client.clear()
    await offlineCatalog.remove('game:road')
  }
})

it.each(['1', '2'])('keeps only a warm round of the current edition when the network drops (cache %s)', async edition => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const online = onlineManager.isOnline()
  client.setQueryData(gameQueryKeys.payload('deck', deck.id, edition, 'ru'), deck.payload.cards)
  mockRequest.mockImplementation(() => new Promise(() => {}))
  onlineManager.setOnline(true)
  try {
    const page = await renderHook(() => useGameActivityPage(deck.id, { kind: 'activity', activity: deck }), { wrapper })
    expect(page.result.current.state.status).toBe('found')
    await act(async () => { onlineManager.setOnline(false) })
    await waitFor(() => expect(page.result.current.state.status).toBe(edition === '1' ? 'found' : 'needs_network'))
    await page.unmount()
  } finally {
    onlineManager.setOnline(online)
    client.clear()
  }
})

it('does not keep a worksheet from the online loader when the network drops or reconnects', async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const online = onlineManager.isOnline()
  mockRequest.mockImplementation(() => new Promise(() => {}))
  onlineManager.setOnline(true)
  try {
    const page = await renderHook(() => useGameActivityPage(worksheet.id, { kind: 'activity', activity: worksheet }), { wrapper })
    expect(page.result.current.state.status).toBe('found')
    await act(async () => { onlineManager.setOnline(false) })
    await waitFor(() => expect(page.result.current.state.status).toBe('needs_network'))
    await act(async () => { onlineManager.setOnline(true) })
    expect(page.result.current.state.status).toBe('loading')
    await page.unmount()
  } finally {
    onlineManager.setOnline(online)
    client.clear()
  }
})
