import type React from 'react'

let createElement: typeof React.createElement
let testDom: typeof import('@testing-library/react/pure')
let ChatView: typeof import('@/components/messages/ChatView').default
let QueryClient: typeof import('@tanstack/react-query').QueryClient
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@expo/vector-icons/Feather', () => ({ __esModule: true, default: () => null }))
  ;({ createElement } = require('react'))
  testDom = require('@testing-library/react/pure')
  ;({ QueryClient, QueryClientProvider } = require('@tanstack/react-query'))
  ChatView = require('@/components/messages/ChatView').default
})

afterEach(() => testDom.cleanup())

it('does not send Enter during IME; separate Enter sends once and Shift+Enter stays a newline', () => {
  const { render, screen, fireEvent } = testDom
  const onSend = jest.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(createElement(QueryClientProvider, { client },
    createElement(ChatView, {
      messages: [], loading: false, sending: false, currentUserId: '1',
      otherUserName: 'Synthetic peer', otherUserId: 2, onSend, onBack: jest.fn(),
    })))
  const input = screen.getByRole('textbox', { name: 'Поле ввода сообщения' })
  fireEvent.change(input, { target: { value: '入力' } })
  fireEvent.compositionStart(input)
  expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: true })).toBe(true)
  expect(fireEvent.keyDown(input, { key: 'Enter', isComposing: false })).toBe(true)
  expect(onSend).not.toHaveBeenCalled()
  fireEvent.compositionEnd(input)
  expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })).toBe(true)
  expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(true)
  expect(onSend).not.toHaveBeenCalled()
  expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false)
  expect(onSend).toHaveBeenCalledTimes(1)
  expect(onSend).toHaveBeenCalledWith('入力')
})
