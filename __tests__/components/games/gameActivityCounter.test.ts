import { reportGameActivityEvent } from '@/components/games/gameActivityApi'

const mockPost = jest.fn()
let mockConsent: { analytics: boolean } | null = null

jest.mock('@/api/client', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }))
jest.mock('@/utils/consent', () => ({ readConsent: () => mockConsent }))

beforeEach(() => {
  mockPost.mockReset().mockResolvedValue(undefined)
  mockConsent = null
})

describe('anonymous activity counter (#4272, #4277 design D2)', () => {
  it('counts a catalog activity once, with no personal data, only after analytics consent', () => {
    mockConsent = { analytics: true }
    reportGameActivityEvent({ id: 'quiz-poland', origin: 'api' }, 'complete', 'article')
    expect(mockPost).toHaveBeenCalledTimes(1)
    const [path, body] = mockPost.mock.calls[0]
    expect(path).toBe('/games/activities/quiz-poland/events/')
    expect(body).toEqual({ event: 'complete', platform: expect.any(String), source: 'article' })
  })

  it('sends nothing without consent or for an activity that lives only in the manifest', () => {
    reportGameActivityEvent({ id: 'quiz-poland', origin: 'api' }, 'open', 'catalog')
    mockConsent = { analytics: false }
    reportGameActivityEvent({ id: 'quiz-poland', origin: 'api' }, 'open', 'catalog')
    mockConsent = { analytics: true }
    reportGameActivityEvent({ id: 'quiz-poland', origin: 'manifest' }, 'open', 'catalog')
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('swallows a counter failure: the game goes on', async () => {
    mockConsent = { analytics: true }
    mockPost.mockRejectedValueOnce(new Error('offline'))
    expect(() => reportGameActivityEvent({ id: 'quiz-poland', origin: 'api' }, 'open', 'direct')).not.toThrow()
    await Promise.resolve()
  })
})
