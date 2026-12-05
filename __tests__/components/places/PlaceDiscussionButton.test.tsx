import React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { applyAuthorBlock, resetBlockedAuthorStateForTests } from '@/api/blockSensitiveQueries'
import { deletePlaceComment, getPlaceComments, postPlaceComment, type PlaceComment } from '@/api/placeComments'
import { queryKeys } from '@/api/queryKeys'
import PlaceDiscussionButton from '@/components/places/PlaceDiscussionButton'
import { useAuthStore } from '@/stores/authStore'
import { useHiddenContentStore } from '@/stores/hiddenContentStore'
import { createTestQueryClient } from '@/__tests__/helpers/testQueryClient'

const mockRequireAuth = jest.fn(() => false)
const mockRequireAuthParams = jest.fn()
jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: (params: unknown) => {
    mockRequireAuthParams(params)
    return { requireAuth: mockRequireAuth }
  },
}))
const mockSetParams = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), setParams: mockSetParams }),
}))
jest.mock('@/components/ui/ToastHost', () => {
  const { View } = require('react-native')
  return () => <View testID="place-comments-toast-host" />
})
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn(async () => true) }))
jest.mock('@/api/placeComments', () => ({
  PLACE_COMMENT_MAX_LENGTH: 10_000,
  getPlaceComments: jest.fn(),
  postPlaceComment: jest.fn(),
  deletePlaceComment: jest.fn(),
}))

const get = jest.mocked(getPlaceComments)
const post = jest.mocked(postPlaceComment)
const remove = jest.mocked(deletePlaceComment)
const entry = (id: number, text: string, user = 8): PlaceComment => ({
  id, text, user, created_at: '2026-11-06T10:00:00Z', user_name: `Автор ${user}`, user_avatar: null,
})

const renderDiscussions = async () => {
  const client = createTestQueryClient()
  const view = await render(
    <QueryClientProvider client={client}>
      <PlaceDiscussionButton pointId={101} placeTitle="Замок" />
      <PlaceDiscussionButton pointId={202} placeTitle="Парк" />
    </QueryClientProvider>,
  )
  return { ...view, client, open: () => fireEvent.press(view.getByTestId('place-discussion-101')) }
}

const originalOS = Platform.OS
afterEach(() => {
  ;(Platform as { OS: string }).OS = originalOS
  window.history.replaceState(null, '', '/')
})

beforeEach(() => {
  jest.clearAllMocks()
  get.mockReset()
  post.mockReset()
  remove.mockReset()
  useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
  useHiddenContentStore.setState({ byOwner: {} })
  resetBlockedAuthorStateForTests()
})

it('queries only the opened place for a guest, dedupes its cursor pages and offers sign-in', async () => {
  const first = entry(1, 'Первая заметка')
  get.mockResolvedValueOnce({ results: [first], next: 'after-first' })
    .mockResolvedValueOnce({ results: [first, entry(2, 'Вторая заметка')], next: 'after-first' })
  const view = await renderDiscussions()
  expect(get).not.toHaveBeenCalled()

  await view.open()
  await waitFor(() => expect(view.getByText(first.text)).toBeTruthy())
  expect(view.getByText('Комментарии · Замок')).toBeTruthy()
  expect(view.queryByLabelText('Поле ввода комментария')).toBeNull()
  await fireEvent.press(view.getByLabelText('Показать ещё комментарии'))
  await waitFor(() => expect(view.getByText('Вторая заметка')).toBeTruthy())
  expect(view.getAllByText(first.text)).toHaveLength(1)
  expect(view.queryByLabelText('Показать ещё комментарии')).toBeNull()
  expect(get.mock.calls.map(([point, cursor]) => [point, cursor])).toEqual([[101, null], [101, 'after-first']])

  await fireEvent.press(view.getByLabelText('Войти, чтобы оставить комментарий'))
  expect(mockRequireAuth).toHaveBeenCalledTimes(1)
  expect(view.queryByTestId('place-comments-list')).toBeNull()
  expect(post).not.toHaveBeenCalled()
})

it('offers an explicit retry for an unavailable discussion before showing an empty list', async () => {
  get.mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }))
    .mockResolvedValueOnce({ results: [], next: null })
  const view = await renderDiscussions()
  await view.open()
  await waitFor(() => expect(view.getByLabelText('Повторить')).toBeTruthy())
  expect(view.queryByText('Пока нет комментариев')).toBeNull()
  await fireEvent.press(view.getByLabelText('Повторить'))
  await waitFor(() => expect(view.getByText('Пока нет комментариев')).toBeTruthy())
  expect(get).toHaveBeenCalledTimes(2)
})

it('stops rendering cached comments and the composer when a refresh denies access to the place', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '7' })
  get.mockResolvedValueOnce({ results: [entry(1, 'Раньше видно')], next: null })
    .mockRejectedValueOnce(Object.assign(new Error('Not found'), { status: 404 }))
  const view = await renderDiscussions()
  await view.open()
  await waitFor(() => expect(view.getByText('Раньше видно')).toBeTruthy())
  expect(view.getByLabelText('Поле ввода комментария')).toBeTruthy()

  await act(() => view.client.invalidateQueries({ queryKey: queryKeys.placeComments('7', 101) }))
  await waitFor(() => expect(view.getByLabelText('Повторить')).toBeTruthy())
  expect(view.queryByText('Раньше видно')).toBeNull()
  expect(view.queryByLabelText('Поле ввода комментария')).toBeNull()
})

it('preserves the draft after failure, then shows the published reply from the list and deletes only own content', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '7' })
  const other = entry(2, 'Чужая заметка')
  const own = entry(3, '<b>Моя заметка</b>', 7)
  get.mockResolvedValueOnce({ results: [other], next: null })
    .mockResolvedValueOnce({ results: [own, other], next: null })
    .mockResolvedValueOnce({ results: [other], next: null })
  post.mockRejectedValueOnce(new Error('disconnected')).mockResolvedValueOnce({ heldForModeration: false })
  remove.mockResolvedValueOnce(undefined)
  const view = await renderDiscussions()
  await view.open()
  const input = 'Поле ввода комментария'
  const submit = 'Отправить комментарий'
  await waitFor(() => expect(view.getByLabelText(input)).toBeTruthy())
  expect(view.queryByTestId('place-comment-delete-2')).toBeNull()
  expect(view.getByTestId('place-comment-safety-2-menu')).toBeTruthy()
  await fireEvent.changeText(view.getByLabelText(input), ` ${own.text} `)
  await fireEvent.press(view.getByLabelText(submit))
  await waitFor(() => expect(view.getByText('Не удалось отправить комментарий. Попробуйте ещё раз.')).toBeTruthy())
  expect(view.getByLabelText(input).props.value).toBe(` ${own.text} `)

  await fireEvent.press(view.getByLabelText(submit))
  await waitFor(() => expect(view.getByText(own.text)).toBeTruthy())
  expect(post).toHaveBeenLastCalledWith(101, own.text, expect.any(Function))
  expect(view.getByLabelText(input).props.value).toBe('')
  expect(view.queryByTestId('place-comment-safety-3-menu')).toBeNull()
  await fireEvent.press(view.getByTestId('place-comment-delete-3'))
  await waitFor(() => expect(view.queryByText(own.text)).toBeNull())
  expect(remove).toHaveBeenCalledWith(101, 3, expect.any(Function))
  expect(view.getByText(other.text)).toBeTruthy()
})

it('does not expose a POST response that the moderated list leaves out', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '7' })
  get.mockResolvedValue({ results: [], next: null })
  post.mockResolvedValueOnce({ heldForModeration: true })
  const view = await renderDiscussions()
  await view.open()
  const input = 'Поле ввода комментария'
  await waitFor(() => expect(view.getByLabelText(input)).toBeTruthy())
  await fireEvent.changeText(view.getByLabelText(input), 'На модерации')
  await fireEvent.press(view.getByLabelText('Отправить комментарий'))
  await waitFor(() => expect(view.getByLabelText(input).props.value).toBe(''))
  expect(get).toHaveBeenCalledTimes(2)
  expect(view.queryByText('На модерации')).toBeNull()
  expect(view.getByText('Пока нет комментариев')).toBeTruthy()
  expect(view.getByText('Комментарий отправлен на проверку. Он появится после одобрения.')).toBeTruthy()
})

it('uses the common block registry to immediately remove foreign content from the visible discussion', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '7' })
  get.mockResolvedValueOnce({ results: [entry(5, 'Заблокированный автор'), entry(6, 'Оставшийся комментарий', 9)], next: null })
  const view = await renderDiscussions()
  await view.open()
  await waitFor(() => expect(view.getByText('Заблокированный автор')).toBeTruthy())
  await act(() => applyAuthorBlock(view.client, 8))
  await waitFor(() => expect(view.queryByText('Заблокированный автор')).toBeNull())
  expect(view.getByText('Оставшийся комментарий')).toBeTruthy()
})

it('retains a toast host above the native sheet panel for report feedback, removed with the sheet', async () => {
  useAuthStore.setState({ isAuthenticated: true, userId: '7' })
  get.mockResolvedValueOnce({ results: [entry(2, 'Чужая заметка')], next: null })
  const view = await renderDiscussions()
  expect(view.queryByTestId('place-comments-toast-host')).toBeNull()
  await view.open()
  await waitFor(() => expect(view.getByTestId('place-comment-safety-2-menu')).toBeTruthy())
  // Report/hide/block toasts fire after the reason sheet closes: the host must
  // sit in BottomSheet's modalContent slot, outside the constrained panel.
  expect(within(view.getByTestId('bottom-sheet-root')).getAllByTestId('place-comments-toast-host')).toHaveLength(1)
  expect(within(view.getByTestId('bottom-sheet-panel')).queryByTestId('place-comments-toast-host')).toBeNull()

  await fireEvent.press(view.getByTestId('bottom-sheet-backdrop'))
  await waitFor(() => expect(view.queryByTestId('place-comments-list')).toBeNull())
  expect(view.queryByTestId('place-comments-toast-host')).toBeNull()
})

// #3706: гость уходит на вход из обсуждения. Текущая запись истории и адрес
// возврата помнят обсуждение, поэтому «Назад» и возврат после входа открывают
// именно его; закрытие человеком убирает ключ из адреса.
it('remembers the open discussion in the address when a guest leaves to sign in, and reopens it on return', async () => {
  ;(Platform as { OS: string }).OS = 'web'
  window.history.replaceState({ id: 'entry-places' }, '', '/places?places_source=desktop_navigation')
  get.mockResolvedValue({ results: [entry(1, 'Первая заметка')], next: null })
  const view = await renderDiscussions()
  await view.open()
  await waitFor(() => expect(view.getByText('Первая заметка')).toBeTruthy())
  expect(mockRequireAuthParams).toHaveBeenLastCalledWith(expect.objectContaining({
    intent: 'comment',
    redirect: '/places?places_source=desktop_navigation&discussion=101',
  }))

  await fireEvent.press(view.getByLabelText('Войти, чтобы оставить комментарий'))
  expect(mockRequireAuth).toHaveBeenCalledTimes(1)
  expect(view.queryByTestId('place-comments-list')).toBeNull()
  // Запись истории та же (`state` сохранён), в адресе — ключ обсуждения.
  expect(window.location.search).toBe('?places_source=desktop_navigation&discussion=101')
  expect(window.history.state).toEqual({ id: 'entry-places' })
  expect(mockSetParams).not.toHaveBeenCalled()

  // «Назад» со входа: роутер читает адрес записи, экран отдаёт `?discussion=`
  // карточке своей точки (адрес читается один раз на экране, не в карточке).
  await view.rerender(
    <QueryClientProvider client={view.client}>
      <PlaceDiscussionButton pointId={101} placeTitle="Замок" requestedFromUrl />
      <PlaceDiscussionButton pointId={202} placeTitle="Парк" />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(view.getByText('Комментарии · Замок')).toBeTruthy())
  expect(view.queryByText('Комментарии · Парк')).toBeNull()
  expect(view.getByTestId('place-discussion-101').props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }))

  await fireEvent.press(view.getByLabelText('Закрыть'))
  expect(view.queryByTestId('place-comments-list')).toBeNull()
  expect(mockSetParams).toHaveBeenCalledWith({ discussion: undefined })
  expect(window.location.search).toBe('?places_source=desktop_navigation')
})
