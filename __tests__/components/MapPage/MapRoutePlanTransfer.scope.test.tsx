import { act, render, waitFor } from '@testing-library/react-native'
import Button from '@/components/ui/Button'
import MapRoutePlanTransfer from '@/components/MapPage/MapRoutePlanTransfer'
import type { RoutePoint } from '@/types/route'

let mockOwner: string | null = '1'
let mockGeneration = 1
let mockMark = 1
let mockTransition = 1
let mockBlocked = false
const mockSave = jest.fn(async (_input: unknown, _scope: unknown) => 'synthetic-draft')
const mockPush = jest.fn()
const mockAuth = () => ({ authReady: true, isAuthenticated: mockOwner !== null, userId: mockOwner })
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => mockAuth(), subscribe: () => () => {} },
  getAuthSessionGeneration: () => mockGeneration,
}))
// Deliberately suppress subscription/rerender to exercise the exact stale
// rendered callback during owner publication, not just post-render rejection.
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => mockMark, subscribeSessionWriteMark: () => () => {} }))
jest.mock('@/utils/authTransition', () => ({
  getAuthTransitionRevision: () => mockTransition, isAuthTransitionBlocked: () => mockBlocked,
  subscribeAuthTransition: () => () => {}, authTransitionAbort: () => Object.assign(new Error('obsolete'), { name: 'AbortError' }),
}))
jest.mock('@/stores/routeStore', () => ({ useRouteStore: (select: (state: { bikeType: string }) => unknown) => select({ bikeType: 'regular' }) }))
jest.mock('@/utils/mapTripPlanDraftStorage', () => ({ mapDraftStorage: { save: (...args: unknown[]) => mockSave(args[0], args[1]) } }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/components/ui/Button', () => ({
  __esModule: true,
  default: jest.fn(({ label, testID, onPress, disabled }: { label: string; testID: string; onPress: () => void; disabled: boolean }) => {
    const { Pressable, Text } = require('react-native')
    return <Pressable testID={testID} onPress={onPress} disabled={disabled}><Text>{label}</Text></Pressable>
  }),
}))
const points = (name: string): RoutePoint[] => [
  { id: 'a', type: 'start', address: name, coordinates: { lat: 50, lng: 19 }, timestamp: 1 },
  { id: 'b', type: 'end', address: 'Finish', coordinates: { lat: 50.1, lng: 19.1 }, timestamp: 2 },
]
const committedPress = () => {
  const prop = jest.mocked(Button).mock.calls.filter(([p]) => p.testID === 'map-transfer-route-to-plan' && !p.disabled).at(-1)?.[0]
  expect(prop?.onPress).toEqual(expect.any(Function))
  return prop!.onPress as () => void
}
beforeEach(() => {
  jest.clearAllMocks(); mockOwner = '1'; mockGeneration = 1; mockMark = 1; mockTransition = 1; mockBlocked = false
})

it.each(['owner', 'same-owner rotation', 'uncertain publication'] as const)('refuses stale retained transfer before rerender: %s (#4517)', async change => {
  const oldPoints = points('A private route')
  const view = await render(<MapRoutePlanTransfer points={oldPoints} transport="foot" />)
  const old = committedPress()
  if (change === 'owner') { mockOwner = '2'; mockGeneration++ }
  else if (change === 'same-owner rotation') mockMark++
  else { mockBlocked = true; mockTransition++ }
  // Old frame must not manufacture a fresh scope or save any coordinates.
  await act(async () => { old() })
  expect(mockSave).not.toHaveBeenCalled(); expect(mockPush).not.toHaveBeenCalled()
  if (mockBlocked) { mockBlocked = false; mockTransition++ }
  mockOwner = '2'; mockGeneration++
  await view.rerender(<MapRoutePlanTransfer points={points('B route')} transport="bike" />)
  const fresh = committedPress()
  await act(async () => { old(); fresh() })
  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1))
  expect(mockSave).toHaveBeenCalledTimes(1)
  expect(mockSave.mock.calls[0][0]).toMatchObject({ transport: 'bike', points: [{ title: 'B route' }, { title: 'Finish' }] })
  expect(mockSave.mock.calls[0][1]).toMatchObject({ owner: '2' })
})
