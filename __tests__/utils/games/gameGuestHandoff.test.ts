// #4404: гостевой прогресс игр уходит на сервер перед регистрацией (#4279), чтобы
// подтверждение по письму в другом браузере перенесло его в аккаунт.

const mockSendGameGuestHandoff = jest.fn()

jest.mock('@/api/gameProgress', () => ({
  sendGameGuestHandoff: (...args: unknown[]) => mockSendGameGuestHandoff(...args),
}))

jest.mock('@/utils/questAnswerTelemetry', () => ({
  getQuestAttemptSessionKey: jest.fn().mockResolvedValue('6a2955c0-0000-4000-8000-000000000003'),
}))

import { ApiError } from '@/api/clientErrors'
import { useGameProgressStore } from '@/stores/gameProgressStore'
import { prepareGameGuestHandoff } from '@/utils/games/gameGuestHandoff'

const DONE_AT = '2026-12-10T10:00:00.000Z'

beforeEach(() => {
  jest.clearAllMocks()
  mockSendGameGuestHandoff.mockResolvedValue(undefined)
  useGameProgressStore.setState({ byOwner: {} })
})

describe('prepareGameGuestHandoff', () => {
  it('sends the guest facts (no round, no route tasks) and returns the session key after the answer', async () => {
    useGameProgressStore.setState({
      byOwner: {
        guest: {
          activities: {
            'quiz:poland': { edition: '3', status: 'completed', bestScore: 4, firstCompletedAt: DONE_AT, round: { index: 1 } },
          },
          routeTasks: { '201:mir': 'done' },
        },
        u7: { activities: { 'quiz:world': { edition: '1', status: 'started', bestScore: null, firstCompletedAt: null } }, routeTasks: {} },
      },
    })

    await expect(prepareGameGuestHandoff()).resolves.toBe('6a2955c0-0000-4000-8000-000000000003')

    expect(mockSendGameGuestHandoff).toHaveBeenCalledTimes(1)
    expect(mockSendGameGuestHandoff).toHaveBeenCalledWith({
      session_key: '6a2955c0-0000-4000-8000-000000000003',
      progress: { activities: { 'quiz:poland': { edition: '3', status: 'completed', bestScore: 4, firstCompletedAt: DONE_AT } } },
    })
    // Снимок не трогает локальную копию: перенос в этом браузере делает `adoptGuest`.
    expect(useGameProgressStore.getState().byOwner.guest.activities['quiz:poland'].round).toEqual({ index: 1 })
  })

  it('sends nothing without guest activities (route tasks alone are not synced)', async () => {
    await expect(prepareGameGuestHandoff()).resolves.toBeNull()
    useGameProgressStore.setState({ byOwner: { guest: { activities: {}, routeTasks: { '201:mir': 'done' } } } })
    await expect(prepareGameGuestHandoff()).resolves.toBeNull()
    expect(mockSendGameGuestHandoff).not.toHaveBeenCalled()
  })

  it('a refused (400: no known activity) or failed snapshot gives no key and does not block registration', async () => {
    useGameProgressStore.setState({
      byOwner: { guest: { activities: { 'deck:draft': { edition: '1', status: 'started', bestScore: null, firstCompletedAt: null } }, routeTasks: {} } },
    })
    mockSendGameGuestHandoff.mockRejectedValueOnce(new ApiError(400, 'No known game activities'))
    await expect(prepareGameGuestHandoff()).resolves.toBeNull()

    mockSendGameGuestHandoff.mockRejectedValueOnce(new Error('Network request failed'))
    await expect(prepareGameGuestHandoff()).resolves.toBeNull()
  })
})
