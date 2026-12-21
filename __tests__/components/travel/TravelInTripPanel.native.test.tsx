import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react-native'

import { parseGameActivityCard, type GameActivity } from '@/components/games/gameActivity'
import TravelInTripPanel from '@/components/travel/details/sections/TravelInTripPanel'
import { translate as t } from '@/i18n'
import type { Travel } from '@/types/types'

const mockReadGames = jest.fn()
const mockNetwork = jest.fn()
const mockShare = jest.fn()
jest.mock('@/services/offline/useOfflineGames', () => ({ useOfflineGames: (id: number) => mockReadGames(id) }))
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockNetwork(...args) } }))
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockNetwork(...args) }))
jest.mock('@/utils/games/gameFileAction', () => ({ startGameFileAction: (uri: string) => mockShare(uri) }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn(), sendAnalyticsEvent: jest.fn() }))
jest.mock('@/components/games/useGameProgressOwner', () => ({ useGameProgressOwner: () => 'guest' }))

const article = {
  id: 201, activities_count: 2, travelAddress: [{ id: 37, name: 'Ворота' }],
} as Travel & { activities_count: number }
const coloring = {
  ...parseGameActivityCard({ slug: 'castle', kind: 'coloring', title: 'Замок', edition: 1 })!,
  printUrl: 'file:///documents/offline-content/v1/assets/travel%3A201/1/0.pdf',
}
const tasks = {
  ...parseGameActivityCard({ slug: 'road', kind: 'route-tasks', title: 'Маршрут', legacy_id: 'pack', edition: 1 })!,
  payload: {
    schemaVersion: 1, id: 'pack', travelId: 201,
    tasks: [{ id: 'one', pointId: 37, title: 'Башня', instruction: 'Найди башню' }],
  },
}

function openArticle(activities: GameActivity[], pending = false) {
  mockReadGames.mockReturnValue({ activities, offline: true, pending })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <TravelInTripPanel travel={article} onUnavailable={jest.fn()} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  mockShare.mockResolvedValue(true)
})

it('opens saved stops and passes the local PDF to the share action without a catalog, manifest or JSON request', async () => {
  await openArticle([coloring, tasks])
  expect(mockReadGames).toHaveBeenCalledWith(201)
  expect(screen.getByText(t('offline:gamesSaved'))).toBeTruthy()
  await fireEvent.press(screen.getByText(t('gamesStatic:pdfShort')))
  expect(mockShare).toHaveBeenCalledWith(coloring.printUrl)
  await fireEvent.press(screen.getByTestId('travel-in-trip-tasks-toggle'))
  await fireEvent.press(screen.getByText('Ворота'))
  expect(screen.getByText('Найди башню')).toBeTruthy()
  expect(mockNetwork).not.toHaveBeenCalled()
})

it('shows a non-actionable network hint for a missing package only after reading storage', async () => {
  const pending = await openArticle([], true)
  expect(pending.toJSON()).toBeNull()
  await pending.unmount()
  await openArticle([])
  expect(screen.getByText(t('offline:gamesNeedNetwork'))).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
  expect(mockNetwork).not.toHaveBeenCalled()
})

it('rejects tasks belonging to a different article without falling back to a network request', async () => {
  await openArticle([{ ...tasks, payload: { ...tasks.payload, travelId: 202 } }])
  await fireEvent.press(screen.getByTestId('travel-in-trip-tasks-toggle'))
  expect(screen.getByText(t('offline:gamesNeedNetwork'))).toBeTruthy()
  expect(screen.queryByText('Ворота')).toBeNull()
  expect(mockNetwork).not.toHaveBeenCalled()
})
