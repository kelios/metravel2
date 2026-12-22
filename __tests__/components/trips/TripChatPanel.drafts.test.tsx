import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { TripChatPanel } from '@/components/trips/chat/TripChatPanel'
import type { TripChatMessage, TripChatThread } from '@/api/tripChat'
import { queryKeys } from '@/api/queryKeys'

const mockAuth = { isAuthenticated: true, userId: '1' }
const mockSend = jest.fn()
const mockThreads = jest.fn()
const mockMessages = jest.fn()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (s: typeof mockAuth) => unknown) => selector(mockAuth), { getState: () => mockAuth }),
  getAuthSessionGeneration: () => 0,
}))
jest.mock('@/api/userSafety', () => require('../../helpers/contentSafetyMocks').userSafetyApiMock)
jest.mock('@/api/tripChat', () => ({
  fetchTripChat: (id: number) => mockThreads(id),
  fetchTripChatMessages: (id: number) => mockMessages(id),
  sendTripMessage: (input: unknown, beforeFetch?: () => void) => {
    beforeFetch?.()
    return mockSend(input)
  },
  markTripChatRead: jest.fn(async () => ({})),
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
    await act(async()=>{ui.client.setQueryData(queryKeys.tripChat(99),thread(99,true));reject(Object.assign(new Error('archived'),{status:403}))})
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
    await act(async()=>{ui.client.setQueryData(queryKeys.tripChat(99),thread(99,true));onlineManager.setOnline(true);await ui.client.resumePausedMutations()})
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
