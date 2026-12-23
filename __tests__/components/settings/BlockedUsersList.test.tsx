// #2134: список «Заблокированные» — пустое, ошибочное и непустое состояния;
// разблокировка только после подтверждения.
import React from 'react'
import { fireEvent, render, waitFor, act } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '1' }))
let mockGeneration = 1
jest.mock('@/stores/authStore', () => ({
  getAuthSessionGeneration: () => mockGeneration,
  useAuthStore: Object.assign((selector: (state: { authReady: boolean }) => unknown) => selector({ authReady: true }), {
    getState: () => ({ isAuthenticated: true, userId: '1' }),
  }),
}))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn(() => Promise.resolve(true)) }))
jest.mock('@/api/userSafety', () => ({
  __esModule: true,
  blockUser: jest.fn(),
  unblockUser: jest.fn(() => Promise.resolve()),
  reportContent: jest.fn(),
  fetchReportReasons: jest.fn(() => Promise.resolve([])),
  fetchBlockedUsers: jest.fn(),
}))

import BlockedUsersList from '@/components/settings/BlockedUsersList'
import { fetchBlockedUsers, unblockUser } from '@/api/userSafety'
import { confirmAction } from '@/utils/confirmAction'
import { resetBlockedAuthorStateForTests } from '@/api/blockSensitiveQueries'

const renderList = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return await render(
    <QueryClientProvider client={qc}>
      <BlockedUsersList />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  mockGeneration = 1
  resetBlockedAuthorStateForTests()
})

describe('BlockedUsersList', () => {
  it('shows the empty state when nobody is blocked', async () => {
    ;(fetchBlockedUsers as jest.Mock).mockResolvedValue([])
    const { findByTestId } = await renderList()
    expect(await findByTestId('blocked-users-empty')).toBeTruthy()
  })

  it('shows a retryable error state', async () => {
    // 403 хук не ретраит (`useUserSafety` retry) — состояние ошибки сразу.
    const { ApiError } = jest.requireActual('@/api/client')
    ;(fetchBlockedUsers as jest.Mock).mockRejectedValue(new ApiError(403, 'forbidden'))
    const { findByTestId } = await renderList()
    expect(await findByTestId('blocked-users-error')).toBeTruthy()
  })

  it('lists blocked users by their `user` id and unblocks after confirmation', async () => {
    ;(fetchBlockedUsers as jest.Mock)
      .mockResolvedValueOnce([{ id: 500, user: 7, first_name: 'Иван', last_name: 'Петров', avatar: null }])
      .mockResolvedValue([])
    const { findByTestId, getByText, queryByTestId } = await renderList()
    expect(await findByTestId('blocked-user-7')).toBeTruthy()
    expect(getByText('Иван Петров')).toBeTruthy()

    ;(confirmAction as jest.Mock).mockResolvedValueOnce(false)
    await act(async () => {
      await fireEvent.press(getByText('Разблокировать'))
    })
    expect(unblockUser).not.toHaveBeenCalled()

    await act(async () => {
      await fireEvent.press(getByText('Разблокировать'))
    })
    await waitFor(() => expect(unblockUser).toHaveBeenCalledWith(7, expect.anything()))
    expect((confirmAction as jest.Mock).mock.calls[1][0].title).toContain('Иван Петров')
    await waitFor(() => expect(queryByTestId('blocked-user-7')).toBeNull())
  })
  it('filters a hundred names locally, clears the filter, and never unblocks until the correct row is chosen', async () => {
    ;(fetchBlockedUsers as jest.Mock).mockResolvedValue(Array.from({ length: 100 }, (_, i) => ({
      id: 500 + i, user: 100 + i, first_name: i === 77 ? 'Целевой' : `Пользователь ${i}`, last_name: 'Тест', avatar: null,
    })))
    const view = await renderList()
    await view.findByTestId('blocked-user-100')
    await fireEvent.changeText(view.getByTestId('blocked-users-search'), 'целевой')
    expect(view.getByTestId('blocked-user-177')).toBeTruthy()
    expect(view.queryByTestId('blocked-user-100')).toBeNull()
    expect(unblockUser).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId('blocked-users-clear-search'))
    expect(view.getByTestId('blocked-user-100')).toBeTruthy()
    await fireEvent.changeText(view.getByTestId('blocked-users-search'), 'missing')
    expect(view.getByTestId('blocked-users-no-matches')).toBeTruthy()
    expect(unblockUser).not.toHaveBeenCalled()
    await fireEvent.changeText(view.getByTestId('blocked-users-search'), 'целевой')
    await fireEvent.press(view.getByTestId('blocked-user-unblock-177'))
    await waitFor(() => expect(unblockUser).toHaveBeenCalledWith(177, expect.anything()))
  })

  it('rejects duplicate confirmations and an ABA session replacement while confirmation is open', async () => {
    ;(fetchBlockedUsers as jest.Mock).mockResolvedValue([{ id: 501, user: 7, first_name: 'Synthetic', last_name: 'User', avatar: null }])
    const view = await renderList()
    await view.findByTestId('blocked-user-7')
    let finish!: (yes: boolean) => void
    ;(confirmAction as jest.Mock).mockReturnValueOnce(new Promise<boolean>(resolve => { finish = resolve }))
    await fireEvent.press(view.getByTestId('blocked-user-unblock-7'))
    await fireEvent.press(view.getByTestId('blocked-user-unblock-7'))
    expect(confirmAction).toHaveBeenCalledTimes(1)
    mockGeneration = 3 // same visible owner, different session
    await act(async () => { finish(true) })
    expect(unblockUser).not.toHaveBeenCalled()
    ;(confirmAction as jest.Mock).mockResolvedValueOnce(true)
    await fireEvent.press(view.getByTestId('blocked-user-unblock-7'))
    await waitFor(() => expect(unblockUser).toHaveBeenCalledWith(7, expect.anything()))
  })

})
