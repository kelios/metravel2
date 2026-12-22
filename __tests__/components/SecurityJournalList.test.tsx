import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import type { SecurityJournalEntryDto, SecurityJournalPage } from '@/api/privacy'
import SecurityJournalList from '@/components/settings/SecurityJournalList'
import { queryKeys } from '@/api/queryKeys'

const mockFetch = jest.fn()
const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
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

  it('shows friendly device details and discloses raw agent only on explicit expand (#4481)', async () => {
    const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/123.0.0.0 Mobile Safari/537.36'
    const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
    const unknown = 'synthetic-unknown-agent'
    mockFetch.mockResolvedValue(page([
      { ...first, id:'device-1',user_agent:android,device:android,ip_address:'192.0.2.1' },
      { ...second, id:'device-2',user_agent:desktop,device:desktop },
      { ...second, id:'device-3',user_agent:unknown,device:unknown },
    ]))
    const ui=await setup()
    await ui.findByText('Мобильное устройство · Android · Chrome · 192.0.2.1')
    expect(ui.getByText('Компьютер · Windows · Chrome')).toBeTruthy()
    expect(ui.getByText('Неизвестное устройство')).toBeTruthy()
    expect(ui.queryByText(android)).toBeNull();expect(ui.queryByText(unknown)).toBeNull()
    await fireEvent.press(ui.getAllByRole('button',{name:'Технические сведения'})[0])
    expect(ui.getByText(android)).toBeTruthy()
    expect(ui.queryByText(unknown)).toBeNull()
    await fireEvent.press(ui.getByRole('button',{name:'Скрыть технические сведения'}))
    expect(ui.queryByText(android)).toBeNull()
  })

  it('filters only explicitly loaded events and preserves pagination through 55 entries (#4482)', async () => {
    const eventRows=(start:number,n:number,type: SecurityJournalEntryDto['event_type'],days:number)=>
      Array.from({length:n},(_,i)=>({...first,id:start+i,event_type:type,created_at:new Date(Date.now()-days*86400000).toISOString(),ip_address:'192.0.2.'+(start+i)}))
    const pages = [eventRows(1,20,'logout',1),eventRows(21,20,'login',4),eventRows(41,15,'login',40)]
    mockFetch.mockImplementation((n:number)=>Promise.resolve({results:pages[n-1],count:55,nextPage:n<3?n+1:null}))
    const ui=await setup()
    await ui.findByText('192.0.2.1')
    expect(ui.getByText('Поиск и фильтры применяются к загруженным событиям (20 из 55). Чтобы искать дальше, загрузите ещё события.')).toBeTruthy()
    await fireEvent.press(ui.getByRole('button',{name:'Фильтры и поиск'}))
    await fireEvent.press(ui.getByRole('radio',{name:'Вход в аккаунт'}))
    expect(ui.getByText('Среди загруженных событий ничего не найдено.')).toBeTruthy()
    await fireEvent.press(ui.getByRole('radio',{name:'Последние 7 дней'}))
    await fireEvent.press(ui.getByRole('button',{name:'Показать ещё'}))
    await ui.findByText('192.0.2.21')
    expect(ui.queryByText('192.0.2.1')).toBeNull()
    await fireEvent.press(ui.getByRole('button',{name:'Показать ещё'}))
    await ui.findByText('Поиск и фильтры применяются к загруженным событиям (55 из 55). Чтобы искать дальше, загрузите ещё события.')
    expect(ui.queryByText('192.0.2.41')).toBeNull()
    await fireEvent.changeText(ui.getByLabelText('Поиск по загруженным событиям'),'192.0.2.22')
    expect(ui.getByText('192.0.2.22')).toBeTruthy()
    expect(ui.queryByText('192.0.2.21')).toBeNull()
    await fireEvent.press(ui.getByRole('button',{name:'Сбросить фильтры'}))
    expect(ui.getByText('192.0.2.1')).toBeTruthy()
    expect(ui.getByText('192.0.2.55')).toBeTruthy()
    expect(mockFetch.mock.calls.map(([n])=>n)).toEqual([1,2,3])
  })

  it('offers intentional navigation to recovery for unknown sign-in, no account mutations (#4484)', async () => {
    mockPush.mockClear()
    mockFetch.mockResolvedValue(page([first]))
    const ui=await setup()
    await ui.findByText('Не узнаёте вход?')
    expect(ui.getByText('Запросите смену пароля. Переход не меняет пароль и не завершает сеансы.')).toBeTruthy()
    await fireEvent.press(ui.getByRole('button',{name:'Восстановление пароля'}))
    expect(mockPush).toHaveBeenCalledWith('/login?mode=recover')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

})
