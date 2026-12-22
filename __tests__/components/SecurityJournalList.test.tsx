import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import type { SecurityJournalEntryDto, SecurityJournalPage } from '@/api/privacy'
import SecurityJournalList from '@/components/settings/SecurityJournalList'
import { queryKeys } from '@/api/queryKeys'

const mockFetch = jest.fn()
jest.mock('@/api/privacy', () => ({
  fetchSecurityJournal: (page: number) => mockFetch(page),
}))
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '42' }))

const first: SecurityJournalEntryDto = { id: 'qa-first', event_type: 'login', created_at: '2026-01-03T10:00:00Z' }
const second: SecurityJournalEntryDto = { id: 'qa-second', event_type: 'password_change', created_at: '2026-01-04T10:00:00Z' }
const page = (results: SecurityJournalEntryDto[], nextPage: number | null = null): SecurityJournalPage => ({
  results, count: nextPage ? 2 : results.length, nextPage,
})
const initialError = 'Не удалось загрузить журнал безопасности.'
const partialError = 'Не удалось загрузить все события. Показаны ранее загруженные записи.'
const client = () => new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: 0 } } })
const setup = async () => {
  const queryClient = client()
  const ui = await render(<QueryClientProvider client={queryClient}><SecurityJournalList /></QueryClientProvider>)
  return { ...ui, queryClient }
}

describe('#4690 security journal load states', () => {
  beforeEach(() => {
    mockFetch.mockReset()
    onlineManager.setOnline(true)
  })
  afterEach(() => onlineManager.setOnline(true))

  it('initial 503 shows retry instead of empty; a real successful empty response alone shows empty', async () => {
    mockFetch.mockRejectedValue(Object.assign(new Error('synthetic unavailable'), { status: 503 }))
    const ui = await setup()
    await ui.findByText(initialError)
    expect(ui.queryByText('Журнал пуст')).toBeNull()
    mockFetch.mockResolvedValue(page([]))
    await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }))
    await ui.findByText('Журнал пуст')
    expect(ui.queryByText(initialError)).toBeNull()
    expect(mockFetch).toHaveBeenLastCalledWith(1)
  })

  it('initial timeout shows error before successful history retry', async () => {
    mockFetch.mockRejectedValue(Object.assign(new Error('synthetic timeout'), { name: 'TimeoutError' }))
    const ui = await setup()
    await ui.findByText(initialError)
    expect(ui.queryByText('Журнал пуст')).toBeNull()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    mockFetch.mockResolvedValue(page([first]))
    await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }))
    await ui.findByText('Вход в аккаунт')
    expect(ui.queryByText(initialError)).toBeNull()
  })

  it('does not show empty or failure while initial load is pending', async () => {
    let finish!: (value: SecurityJournalPage) => void
    mockFetch.mockReturnValue(new Promise<SecurityJournalPage>(resolve => { finish = resolve }))
    const ui = await setup()
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1))
    expect(ui.queryByText('Журнал пуст')).toBeNull()
    expect(ui.queryByText(initialError)).toBeNull()
    await act(async () => { finish(page([])) })
    await ui.findByText('Журнал пуст')
  })

  it('an initially offline paused query is unavailable, not an empty history', async () => {
    onlineManager.setOnline(false)
    mockFetch.mockResolvedValue(page([first]))
    const ui = await setup()
    await ui.findByText(initialError)
    expect(ui.queryByText('Журнал пуст')).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('preserves first-page events and retries only failed next page', async () => {
    mockFetch.mockImplementation((n: number) =>
      n === 1 ? Promise.resolve(page([first], 2)) : Promise.reject(Object.assign(new Error('page failure'), { status: 503 })))
    const ui = await setup()
    await ui.findByText('Вход в аккаунт')
    await fireEvent.press(ui.getByRole('button', { name: 'Показать ещё' }))
    await ui.findByText(partialError)
    expect(ui.getByText('Вход в аккаунт')).toBeTruthy()
    expect(ui.queryByText('Журнал пуст')).toBeNull()
    expect(ui.queryByRole('button', { name: 'Показать ещё' })).toBeNull()
    mockFetch.mockResolvedValue(page([second]))
    await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }))
    await ui.findByText('Смена пароля')
    expect(ui.getByText('Вход в аккаунт')).toBeTruthy()
    expect(ui.queryByText(partialError)).toBeNull()
    expect(mockFetch.mock.calls.filter(([n]) => n === 1)).toHaveLength(1)
    expect(mockFetch).toHaveBeenLastCalledWith(2)
  })

  it('preserves fetched records on a background refresh error and retries the refresh', async () => {
    mockFetch.mockResolvedValue(page([first]))
    const ui = await setup()
    await ui.findByText('Вход в аккаунт')
    mockFetch.mockRejectedValue(Object.assign(new Error('refresh timeout'), { name: 'TimeoutError' }))
    await act(async () => { await ui.queryClient.refetchQueries({ queryKey: queryKeys.securityJournal('42') }) })
    await ui.findByText(partialError)
    expect(ui.getByText('Вход в аккаунт')).toBeTruthy()
    mockFetch.mockResolvedValue(page([second]))
    await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }))
    await ui.findByText('Смена пароля')
    expect(ui.queryByText('Вход в аккаунт')).toBeNull()
    expect(ui.queryByText(partialError)).toBeNull()
    expect(mockFetch).toHaveBeenLastCalledWith(1)
  })
})
