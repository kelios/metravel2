import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { FlatList, View, type FlatListProps } from 'react-native'

import type { Message } from '@/api/messages'
import ChatView from '@/components/messages/ChatView'
import type { ChatListItem } from '@/components/messages/messageTimeline'
import { useHiddenContentStore } from '@/stores/hiddenContentStore'
import { createQueryWrapper } from '../../helpers/testQueryClient'

let mockOwner: string | null = '100'
let mockPhone = false
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/components/layout/ScreenHeaderContext', () => ({
  ...jest.requireActual('@/components/layout/ScreenHeaderContext'),
  useIsScreenHeaderMobile: () => mockPhone,
}))

const rows: Message[] = Array.from({ length: 120 }, (_, index) => ({
  id: index + 1, thread: 10, sender: index === 1 ? 200 : 100,
  text: index === 119 ? 'Адрес вокзала' : `Реплика ${index + 1}`,
  created_at: new Date(Date.UTC(2026, 9, 20 - Math.floor(index / 10), 12, 59 - index)).toISOString(),
}))
const props = {
  messages: rows.slice(0, 3), loading: false, sending: false, currentUserId: '100',
  otherUserName: 'Synthetic', onSend: jest.fn(), onBack: jest.fn(),
}
const show = (extra = {}) => render(<ChatView {...props} {...extra} />, { wrapper: createQueryWrapper().Wrapper })
const scroll = jest.fn()
const offset = jest.fn()
let list: FlatListProps<ChatListItem>

beforeEach(() => {
  jest.clearAllMocks()
  mockOwner = '100'
  mockPhone = false
  useHiddenContentStore.setState({ byOwner: {} })
  // Simulate a virtualized window. Render the first and last message and keep
  // every date row in the real timeline passed to the list.
  const original = FlatList.prototype.render
  jest.spyOn(FlatList.prototype, 'render').mockImplementation(function (this: FlatList<ChatListItem>) {
    if (this.props.testID !== 'messages-scroll-list') return original.call(this)
    this.scrollToIndex = scroll
    this.scrollToOffset = offset
    list = this.props
    const data = Array.from(list.data ?? [])
    return <View>{data.map((item, index) => {
      if (item.type !== 'message' || (index > 2 && index < data.length - 2)) return null
      return <View key={item.data.id}>{list.renderItem?.({ item, index, separators: {
        highlight: jest.fn(), unhighlight: jest.fn(), updateProps: jest.fn(),
      } })}</View>
    })}</View>
  })
})
afterEach(() => {
  jest.restoreAllMocks()
})

it('loads 50 + 50 + 20 explicitly, jumps across dates, highlights the match and keeps the draft', async () => {
  const onLoadMore = jest.fn()
  const page = (size: number) => ({ ...props, messages: rows.slice(0, size), hasMore: size < 120, onLoadMore })
  const ui = await show(page(50))
  await fireEvent.changeText(ui.getByLabelText('Поле ввода сообщения'), 'Unsaved')
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  expect(list.onEndReached).toBeUndefined()
  await fireEvent.changeText(ui.getByTestId('chat-search-input'), '  АДРЕС  ')
  expect(ui.getByText('В загруженных сообщениях совпадений нет')).toBeTruthy()
  expect(onLoadMore).not.toHaveBeenCalled()
  for (const size of [100, 120]) {
    await fireEvent.press(ui.getByTestId('chat-search-load'))
    await ui.rerender(<ChatView {...page(size)} />)
  }
  expect(onLoadMore.mock.calls).toEqual([[], []])
  expect(ui.queryByTestId('chat-search-load')).toBeNull()
  expect(ui.getByText('В загруженных сообщениях 1 из 1')).toBeTruthy()
  expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ index: 130 }))
  expect(within(ui.getByTestId('chat-search-hit')).getByText('Адрес вокзала')).toBeTruthy()
  await fireEvent.press(ui.getByTestId('chat-search-close'))
  expect(ui.getByLabelText('Поле ввода сообщения').props.value).toBe('Unsaved')
  expect(props.onSend).not.toHaveBeenCalled()
})

it('redacts hidden text before matching, lets the owner restore it and removes deleted results', async () => {
  useHiddenContentStore.getState().hide('100', 'message:2')
  const ui = await show()
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Реплика 2')
  expect(JSON.stringify(list.data)).not.toContain('Реплика 2')
  expect(ui.queryByTestId('chat-search-hit')).toBeNull()
  await fireEvent.press(ui.getByTestId('hidden-content-show'))
  expect(ui.getByTestId('chat-search-hit')).toBeTruthy()
  await ui.rerender(<ChatView {...props} messages={[rows[0], rows[2]]} />)
  expect(ui.queryByTestId('chat-search-hit')).toBeNull()
  expect(ui.getByText('В загруженных сообщениях совпадений нет')).toBeTruthy()
})

it('resets even for the same recipients, owner mismatch, mixed snapshots and denied history', async () => {
  const ui = await show()
  for (const next of [[{ ...rows[0], thread: 11 }], [rows[0], { ...rows[1], thread: 11 }], []]) {
    await fireEvent.press(ui.getByTestId('chat-header-search'))
    await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Реплика')
    await ui.rerender(<ChatView {...props} messages={next} />)
    expect(ui.queryByTestId('chat-search-input')).toBeNull()
    if (next.length !== 1) expect(ui.queryByTestId('chat-header-search')).toBeNull()
    await ui.rerender(<ChatView {...props} />)
  }
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  mockOwner = '101'
  await ui.rerender(<ChatView {...props} messages={[...props.messages]} />)
  expect(ui.queryByTestId('chat-search-input')).toBeNull()
  expect(ui.queryByTestId('chat-header-search')).toBeNull()
})

it('ignores a second page request while the first is pending', async () => {
  let release!: () => void
  const page = new Promise<void>(resolve => { release = resolve })
  const onLoadMore = jest.fn(() => page)
  const ui = await show({ hasMore: true, onLoadMore })
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Станция')
  const press = ui.getByTestId('chat-search-load').props.onPress
  await act(async () => {
    press()
    press()
    release()
    await page
  })
  expect(onLoadMore.mock.calls).toEqual([[]])
})

it('rejects a late scroll failure after switching threads with the same recipients', async () => {
  const ui = await show()
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Реплика 2')
  const fail = list.onScrollToIndexFailed!
  await ui.rerender(<ChatView {...props} messages={props.messages.map(row => ({ ...row, thread: 11 }))} />)
  fail({ index: 1, averageItemLength: 80, highestMeasuredFrameIndex: 0 })
  expect(offset).not.toHaveBeenCalled()
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  expect(ui.getByTestId('chat-search-input').props.value).toBe('')
})

it('keeps the query on a page failure and exposes only the existing retry', async () => {
  mockPhone = true
  const onRetryHistory = jest.fn()
  const ui = await show({ hasMore: true, onLoadMore: jest.fn() })
  await fireEvent.press(ui.getByTestId('chat-header-more'))
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  await waitFor(() => expect(ui.getByTestId('chat-search-input')).toBeTruthy())
  await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Станция')
  await ui.rerender(<ChatView {...props} hasMore onLoadMore={jest.fn()} historyError onRetryHistory={onRetryHistory} />)
  expect(ui.queryByTestId('chat-search-load')).toBeNull()
  await fireEvent.press(ui.getByRole('button', { name: 'Повторить' }))
  expect(onRetryHistory).toHaveBeenCalledTimes(1)
  expect(ui.getByTestId('chat-search-input').props.value).toBe('Станция')
})

it('returns to the same sole hit when refining the query after scrolling away', async () => {
  const ui = await show()
  await fireEvent.press(ui.getByTestId('chat-header-search'))
  const input = ui.getByTestId('chat-search-input')
  await fireEvent.changeText(input, 'ка 2')
  await act(() => list.onViewableItemsChanged?.({
    changed: [], viewableItems: [{ key: '10:2', index: 1, item: list.data![1], isViewable: true }],
  }))
  await act(() => list.onViewableItemsChanged?.({ changed: [], viewableItems: [] }))
  await ui.rerender(<ChatView {...props} messages={[...props.messages]} />)
  expect(scroll).toHaveBeenCalledTimes(1)
  await fireEvent.changeText(input, 'Реплика 2')
  expect(scroll.mock.calls.map(([call]) => call.index)).toEqual([1, 1])
})

it('retries an unmeasured row until visible and cancels stale navigation on close', async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate'] })
  try {
    const ui = await show()
    await fireEvent.press(ui.getByTestId('chat-header-search'))
    await fireEvent.changeText(ui.getByTestId('chat-search-input'), 'Реплика')
    await fireEvent.press(ui.getByTestId('chat-search-older'))
    const fail = list.onScrollToIndexFailed!
    const info = { index: 1, averageItemLength: 80, highestMeasuredFrameIndex: 0 }
    fail(info)
    expect(offset).toHaveBeenCalledWith({ offset: 80, animated: false })
    await act(() => jest.advanceTimersByTime(200))
    expect(scroll.mock.calls.map(([call]) => call.index)).toEqual([0, 1, 1])
    await act(() => list.onViewableItemsChanged?.({
      changed: [], viewableItems: [{ key: '10:2', index: 1, item: list.data![1], isViewable: true }],
    }))
    await act(() => jest.advanceTimersByTime(1000))
    expect(scroll).toHaveBeenCalledTimes(3)
    await fireEvent.press(ui.getByTestId('chat-search-newer'))
    await fireEvent.press(ui.getByTestId('chat-search-close'))
    fail(info)
    await act(() => jest.advanceTimersByTime(1000))
    expect(offset).toHaveBeenCalledTimes(1)
    expect(scroll).toHaveBeenCalledTimes(4)
  } finally {
    jest.useRealTimers()
  }
})
