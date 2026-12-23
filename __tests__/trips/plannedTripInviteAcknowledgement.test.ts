const mockRequest = jest.fn()
jest.mock('@/api/client', () => ({
  apiClient: { request: (...args: unknown[]) => mockRequest(...args) },
  ApiError: class extends Error {},
}))
jest.mock('@/utils/devMockFlags', () => ({ resolveDevMockFlag: () => false }))

import { inviteParticipants } from '@/api/plannedTripsRequests'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
const mockAuth = { isAuthenticated: true, userId: '101' as string | null }
let mockGeneration = 0
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: typeof mockAuth) => unknown) => selector(mockAuth), { getState: () => mockAuth }),
  getAuthSessionGeneration: () => mockGeneration,
}))
const scope = () => captureSettingsOwnerScope('101')!

const input = { tripId: 42, userIds: [101, 202] }
beforeEach(() => { mockRequest.mockReset(); mockAuth.userId = '101'; mockAuth.isAuthenticated = true; mockGeneration = 0 })

it.each([{}, null, { invited: -1 }, { invited: 1.5 }, { invited: 3 }, { invited: '2' }])(
  'rejects malformed or impossible acknowledgement %j',
  async body => {
    mockRequest.mockResolvedValueOnce(body)
    await expect(inviteParticipants(input, scope())).rejects.toThrow('Invalid invitation acknowledgement')
  },
)
it.each([503, 403, 404, 409])('does not fabricate success after HTTP %s', async status => {
  const error = Object.assign(new Error('synthetic failure'), { status })
  mockRequest.mockRejectedValueOnce(error)
  await expect(inviteParticipants(input, scope())).rejects.toBe(error)
})
it('preserves partial count and confirms repeated explicit request only from its response', async () => {
  mockRequest.mockResolvedValueOnce({ invited: 1 }).mockResolvedValueOnce({ invited: 2 })
  await expect(inviteParticipants(input, scope())).resolves.toEqual({ invited: 1 })
  await expect(inviteParticipants(input, scope())).resolves.toEqual({ invited: 2 })
  expect(mockRequest.mock.calls).toEqual(Array(2).fill(['/trips/planned/42/invite/', { method: 'POST', body: JSON.stringify({ user_ids: [101, 202] }), beforeFetch: expect.any(Function), scopedMutation: true, headers: {'X-MeTravel-Expected-Owner':'101'} }]))
})


it.each(['101', '202'])('rejects old invitation scope after winner %s is published', async winner => {
  const old = scope()
  mockAuth.userId = winner; mockGeneration++
  await expect(inviteParticipants(input, old)).rejects.toThrow('Settings owner changed')
  expect(mockRequest).not.toHaveBeenCalled()
})

it('requires the original scope immediately before transport and on acknowledged completion', async () => {
  let settle!: (reply: { invited: number }) => void
  mockRequest.mockImplementationOnce((_url, options) => {
    options.beforeFetch()
    return new Promise(resolve => { settle = resolve })
  })
  const pending = inviteParticipants(input, scope())
  const options = mockRequest.mock.calls[0][1]
  mockGeneration++
  expect(() => options.beforeFetch()).toThrow('Settings owner changed')
  settle({ invited: 2 })
  await expect(pending).rejects.toThrow('Settings owner changed')
})
