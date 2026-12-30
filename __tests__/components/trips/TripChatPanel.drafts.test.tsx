import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { TripChatPanel } from '@/components/trips/chat/TripChatPanel'
import { tripChatDateLabel } from '@/utils/tripDateTime'
import type { TripChatMessage, TripChatThread } from '@/api/tripChat'
import { queryKeys } from '@/api/queryKeys'
import { i18n } from '@/i18n'

const mockAuth = { authReady: true, isAuthenticated: true, userId: '1' }
const mockSend = jest.fn()
const mockRead = jest.fn()
const mockThreads = jest.fn()
const mockMessages = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (s: typeof mockAuth) => unknown) => selector(mockAuth), { getState: () => mockAuth, subscribe: () => () => {} }),
  getAuthSessionGeneration: () => 0,
}))
jest.mock('@/api/userSafety', () => require('../../helpers/contentSafetyMocks').userSafetyApiMock)
jest.mock('@/api/tripChat', () => ({
  fetchTripChat: (id: number) => mockThreads(id),
  fetchTripChatMessages: (id: number, options?: unknown) => mockMessages(id, options),
  sendTripMessage: (input: unknown, beforeFetch?: () => void) => {
    beforeFetch?.()
    return mockSend(input)
  },
  markTripChatRead: (threadId: number, lastId: number, beforeFetch: () => void, expectedOwner: string) => {
    expect(expectedOwner).toBe(mockAuth.userId)
    beforeFetch()
    return mockRead(threadId, lastId)
  },
}))
const thread = (id=99, archived=false): TripChatThread => ({
  tripId:id,threadId:id+100,status:archived?'archived':'active',canPost:!archived,participants:[1,2,3],unreadCount:0,
})
const item = (id:number,senderId:number,text:string):TripChatMessage => ({id,threadId:199,senderId,text,createdAt:'2026-01-01T10:00:00Z'})
const inputName='Поле ввода сообщения чата поездки'
const sendName='Отправить сообщение'
const setup=async()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})
  return {client,...await render(<TripChatPanel tripId={99} />, {wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})}
}
beforeEach(()=>{
  jest.clearAllMocks()
  onlineManager.setOnline(true)
  mockThreads.mockImplementation((id:number)=>Promise.resolve(thread(id)))
  mockMessages.mockResolvedValue([])
  mockRead.mockImplementation(async (threadId, id) => ({ threadId, lastReadMessageId: id, unreadCount: 0 }))
})
afterEach(()=>onlineManager.setOnline(true))
describe('#4707 group draft preservation',()=>{
  it('keeps failure in composer with warning then sends once successfully',async()=>{
    mockSend.mockRejectedValueOnce(Object.assign(new Error('synthetic unavailable'),{status:503}))
    const ui=await setup()
    const input=()=>ui.getByLabelText(inputName)
    await ui.findByLabelText(inputName)
    await fireEvent.changeText(input(),'synthetic group draft')
    await fireEvent.press(ui.getByLabelText(sendName))
    await waitFor(()=>expect(mockSend).toHaveBeenCalledTimes(1))
    await ui.findByText('Не удалось отправить сообщение. Текст сохранён.')
    expect(input().props.value).toBe('synthetic group draft')
    const sent=item(9,1,'synthetic group draft')
    mockSend.mockImplementationOnce(async()=>{mockMessages.mockResolvedValue([sent]);return sent})
    await fireEvent.press(ui.getByLabelText(sendName))
    await ui.findByText('synthetic group draft')
    await waitFor(()=>expect(input().props.value).toBe(''))
    expect(mockSend).toHaveBeenCalledTimes(2)
    expect(ui.getAllByText('synthetic group draft')).toHaveLength(1)
  })
  it('archive transition preserves failed draft read-only and switching trip clears it',async()=>{
    let reject!:(e:Error)=>void
    mockSend.mockImplementationOnce(()=>new Promise((_r,j)=>{reject=j}))
    const ui=await setup()
    await ui.findByLabelText(inputName)
    await fireEvent.changeText(ui.getByLabelText(inputName),'restricted draft')
    await fireEvent.press(ui.getByLabelText(sendName))
    await waitFor(()=>expect(mockSend).toHaveBeenCalledTimes(1))
    await act(async()=>{ui.client.setQueryData(queryKeys.tripChat('1',99),thread(99,true));reject(Object.assign(new Error('archived'),{status:403}))})
    await ui.findByText('restricted draft')
    expect(ui.queryByLabelText(sendName)).toBeNull()
    expect(mockSend).toHaveBeenCalledTimes(1)
    await ui.rerender(<TripChatPanel tripId={100}/>)
    await ui.findByLabelText(inputName)
    expect(ui.getByLabelText(inputName).props.value).toBe('')
    expect(ui.queryByText('restricted draft')).toBeNull()
  })
  it('does not send a paused draft after archive status arrives before transport',async()=>{
    const ui=await setup()
    await ui.findByLabelText(inputName)
    onlineManager.setOnline(false)
    await fireEvent.changeText(ui.getByLabelText(inputName),'paused restricted draft')
    await fireEvent.press(ui.getByLabelText(sendName))
    await waitFor(()=>expect(ui.client.getMutationCache().getAll()[0].state.isPaused).toBe(true))
    await act(async()=>{ui.client.setQueryData(queryKeys.tripChat('1',99),thread(99,true));onlineManager.setOnline(true);await ui.client.resumePausedMutations()})
    await ui.findByText('paused restricted draft')
    expect(mockSend).not.toHaveBeenCalled()
    expect(ui.queryByLabelText(sendName)).toBeNull()
  })

})
describe('#4708 group author attribution',()=>{
  it('distinguishes known incoming authors, own sender and does not expose email fallback',async()=>{
    mockMessages.mockResolvedValue([item(2,2,'same'),item(3,3,'same'),item(4,1,'own'),item(5,4,'deleted')])
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    const props={tripId:99,participants:[{id:2,name:'Alice'},{id:3,name:'Bob'},{id:4,name:'private@example.test'}]}
    const ui=await render(<TripChatPanel {...props}/>,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    await ui.findByText('Alice')
    expect(ui.getByText('Bob')).toBeTruthy()
    expect(ui.getByText('Вы')).toBeTruthy()
    expect(ui.getByText('Автор недоступен')).toBeTruthy()
    expect(ui.queryByText('private@example.test')).toBeNull()
  })
})


describe('#4709 archived group history', () => {
  it('does not present cached history or a composer after the older page is forbidden', async () => {
    const rows = Array.from({ length: 50 }, (_, i) => item(120 - i, 2, 'visible ' + (120 - i)))
    mockMessages.mockResolvedValueOnce(rows).mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }))
    const ui = await setup()
    await ui.findByTestId('trip-chat-load-older')
    await fireEvent.press(ui.getByTestId('trip-chat-load-older'))
    await ui.findByText('Не удалось загрузить чат поездки')
    expect(ui.queryByTestId('trip-chat-history')).toBeNull()
    expect(ui.queryByTestId('trip-chat-load-older')).toBeNull()
    expect(ui.queryByLabelText(sendName)).toBeNull()
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('stays visibly offline without queueing an older-page request', async () => {
    const rows = Array.from({ length: 50 }, (_, i) => item(120 - i, 2, 'visible ' + (120 - i)))
    mockMessages.mockResolvedValue(rows)
    const ui = await setup()
    await ui.findByTestId('trip-chat-load-older')
    await act(async () => { onlineManager.setOnline(false) })
    await ui.findByText('Нет соединения. Для загрузки сообщений нужен интернет.')
    await fireEvent.press(ui.getByTestId('trip-chat-load-older'))
    expect(mockMessages).toHaveBeenCalledTimes(1)
    expect(ui.queryByTestId('trip-chat-history')).toBeTruthy()
  })

  it('loads previous pages only on demand and preserves read-only archive', async () => {
    mockThreads.mockResolvedValue(thread(99, true))
    const rows = Array.from({ length: 120 }, (_, i) => item(120 - i, 2, 'row ' + (120 - i)))
    mockMessages.mockImplementation((_id: number, options: { cursor?: string; limit: number }) =>
      Promise.resolve(rows.filter(row => !options.cursor || row.id < Number(options.cursor)).slice(0, options.limit)))
    const ui = await setup()
    const older = () => ui.getByTestId('trip-chat-load-older')
    await ui.findByTestId('trip-chat-load-older')
    expect(mockMessages).toHaveBeenCalledTimes(1)
    expect(ui.queryByLabelText(sendName)).toBeNull()
    await fireEvent.press(older())
    await waitFor(() => expect(mockMessages).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(ui.getByTestId('trip-chat-load-older').props.accessibilityState?.disabled).toBe(false))
    await fireEvent.press(older())
    await waitFor(() => expect(mockMessages).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(ui.queryByTestId('trip-chat-load-older')).toBeNull())
    expect(mockMessages.mock.calls.map(([, options]) => options.cursor)).toEqual([undefined, '71', '21'])
    expect(mockSend).not.toHaveBeenCalled()
  })
})


it('#4712 retries a 503 mark-read only on explicit refresh, never a render loop', async () => {
  mockThreads.mockResolvedValue({ ...thread(99), unreadCount: 1 })
  mockMessages.mockResolvedValueOnce([item(8, 2, 'unread fixture')]).mockResolvedValue([])
  mockRead.mockRejectedValueOnce(Object.assign(new Error('synthetic read failure'), { status: 503 }))
  const ui = await setup()
  await ui.findByText('Не удалось отметить чат прочитанным. Обновите сообщения для повтора.')
  expect(mockRead).toHaveBeenCalledTimes(1)
  expect(mockRead).toHaveBeenLastCalledWith(199, 8)
  await act(async () => {})
  expect(mockRead).toHaveBeenCalledTimes(1)
  expect(ui.client.getQueryData<TripChatThread>(queryKeys.tripChat('1', 99))?.unreadCount).toBe(1)
  await fireEvent.press(ui.getByTestId('trip-chat-refresh-latest'))
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(ui.queryByText('Не удалось отметить чат прочитанным. Обновите сообщения для повтора.')).toBeNull())
  expect(mockRead).toHaveBeenLastCalledWith(199, 8)
  await waitFor(() => expect(ui.client.getQueryData<TripChatThread>(queryKeys.tripChat('1', 99))?.unreadCount).toBe(0))
  await act(async () => {})
  expect(mockRead).toHaveBeenCalledTimes(2)
})


it('marks a new incoming message after initial thread unread count was zero', async () => {
  mockThreads.mockResolvedValue({ ...thread(99), unreadCount: 0 })
  mockMessages.mockResolvedValueOnce([item(8, 1, 'already read fixture')])
    .mockResolvedValueOnce([item(9, 2, 'new incoming fixture')])
  const ui = await setup()
  await ui.findByText('already read fixture')
  expect(mockRead).not.toHaveBeenCalled()
  await fireEvent.press(ui.getByTestId('trip-chat-refresh-latest'))
  await ui.findByText('new incoming fixture')
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1))
  expect(mockRead).toHaveBeenLastCalledWith(199, 9)
  await act(async () => {})
  expect(mockRead).toHaveBeenCalledTimes(1)
})

it('marks the next incoming ID after a pending mark settles with unread count zero', async () => {
  mockThreads.mockResolvedValue({ ...thread(99), unreadCount: 1 })
  mockMessages.mockResolvedValueOnce([item(8, 2, 'first unread fixture')])
    .mockResolvedValueOnce([item(9, 2, 'arrived during mark fixture')])
  let settle!: (result: { threadId: number; lastReadMessageId: number; unreadCount: number }) => void
  mockRead.mockImplementationOnce(() => new Promise(resolve => { settle = resolve }))
  const ui = await setup()
  await waitFor(() => expect(mockRead).toHaveBeenCalledWith(199, 8))
  await fireEvent.press(ui.getByTestId('trip-chat-refresh-latest'))
  await ui.findByText('arrived during mark fixture')
  expect(mockRead).toHaveBeenCalledTimes(1)
  await act(async () => { settle({ threadId: 199, lastReadMessageId: 8, unreadCount: 0 }) })
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2))
  expect(mockRead).toHaveBeenLastCalledWith(199, 9)
})


it('acknowledges incoming initial-head messages even if earlier metadata snapshot said unread zero', async () => {
  mockThreads.mockResolvedValue({ ...thread(99), unreadCount: 0 })
  let resolveHead!: (items: TripChatMessage[]) => void
  mockMessages.mockImplementationOnce(() => new Promise<TripChatMessage[]>(resolve => { resolveHead = resolve }))
  const ui = await setup()
  await waitFor(() => expect(mockMessages).toHaveBeenCalledTimes(1))
  expect(mockRead).not.toHaveBeenCalled()
  // The head arrives after the metadata snapshot, including incoming and own.
  await act(async () => { resolveHead([item(12, 1, 'own'), item(11, 2, 'late incoming'), item(10, 2, 'older incoming')]) })
  await ui.findByText('late incoming')
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1))
  expect(mockRead).toHaveBeenLastCalledWith(199, 11)
  await act(async () => {})
  expect(mockRead).toHaveBeenCalledTimes(1)
})

it('#4712 suppresses repeated forbidden receipt and keeps watermarks per thread', async () => {
  mockThreads.mockImplementation((id: number) => Promise.resolve({ ...thread(id), unreadCount: 2 }))
  mockMessages.mockImplementation((threadId: number) => Promise.resolve([
    { ...item(8, 2, 'synthetic incoming'), threadId },
  ]))
  mockRead.mockRejectedValueOnce(Object.assign(new Error('synthetic forbidden'), { status: 403 }))
  const ui = await setup()
  await ui.findByText('Не удалось отметить чат прочитанным. Обновите сообщения для повтора.')
  await act(async () => {})
  expect(mockRead).toHaveBeenCalledTimes(1)
  expect(mockRead).toHaveBeenLastCalledWith(199, 8)
  await ui.rerender(<TripChatPanel tripId={100} />)
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2))
  expect(mockRead).toHaveBeenLastCalledWith(200, 8)
  await waitFor(() => expect(ui.client.getQueryData<TripChatThread>(queryKeys.tripChat('1', 100))?.unreadCount).toBe(0))
})

it('retires current read and hides history on owner mismatch without reconnect replay', async () => {
  mockMessages.mockResolvedValue([item(8, 2, 'synthetic private row')])
  mockRead.mockRejectedValueOnce(Object.assign(new Error('owner mismatch'), { status: 409 }))
  const ui = await setup()
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(ui.queryByText('synthetic private row')).toBeNull())
  await act(async () => { onlineManager.setOnline(false); onlineManager.setOnline(true) })
  expect(mockRead).toHaveBeenCalledTimes(1)
  expect(ui.queryByLabelText(sendName)).toBeNull()
})

describe('group-chat calendar separators', () => {
  it.each(['ru', 'be', 'uk', 'pl', 'en'] as const)('distinguishes days and years in %s, including midnight in the selected zone', locale => {
    const before = tripChatDateLabel('2025-12-31T22:59:00Z', locale, 'Europe/Warsaw')
    const after = tripChatDateLabel('2025-12-31T23:00:00Z', locale, 'Europe/Warsaw')
    expect(before.dayKey).not.toBe(after.dayKey)
    expect(before.full).not.toBe(after.full)
    expect(after.dayKey).toContain('2026')
    expect(tripChatDateLabel('invalid', locale).full).toBe('')
  })
  it('renders one separator per local day and different visible full timestamps', async () => {
    const a = { ...item(1, 1, 'old'), createdAt: '2026-12-20T14:00:00Z' }
    const b = { ...item(2, 1, 'new'), createdAt: '2026-12-21T14:00:00Z' }
    const c = { ...item(3, 1, 'same day'), createdAt: '2026-12-21T15:00:00Z' }
    mockMessages.mockResolvedValue([a, b, c])
    const view = await setup()
    expect(await view.findByTestId('trip-chat-day-1')).toBeTruthy()
    expect(view.getByTestId('trip-chat-day-2')).toBeTruthy()
    expect(view.queryByTestId('trip-chat-day-3')).toBeNull()
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    expect(view.getByText(tripChatDateLabel(a.createdAt, 'ru', timeZone).full)).toBeTruthy()
    expect(view.getByText(tripChatDateLabel(b.createdAt, 'ru', timeZone).full)).toBeTruthy()
  })
  it('updates already retained message and separator labels on a language change', async () => {
    const previous = i18n.language
    const a = { ...item(1, 1, 'retained'), createdAt: '2026-12-20T14:00:00Z' }
    mockMessages.mockResolvedValue([a])
    try {
      await act(async () => { await i18n.changeLanguage('ru') })
      const view = await setup()
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
      await view.findByText(tripChatDateLabel(a.createdAt, 'ru', zone).full)
      await act(async () => { await i18n.changeLanguage('pl') })
      expect(view.getByTestId('trip-chat-day-1').props.children).toBe(tripChatDateLabel(a.createdAt, 'pl', zone).day)
      expect(view.getByText(tripChatDateLabel(a.createdAt, 'pl', zone).full)).toBeTruthy()
      expect(view.getByText('retained')).toBeTruthy()
      await view.unmount()
    } finally { await act(async () => { await i18n.changeLanguage(previous) }) }
  })

})
