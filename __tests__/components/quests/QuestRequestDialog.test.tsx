// #5537: просьба о квесте из каталога уходит в общий приём обращений.
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, screen } from '@testing-library/react-native'

const mockSendFeedback = jest.fn()
const mockShowToastMessage = jest.fn()
const mockQueueAnalyticsEvent = jest.fn()

jest.mock('@/api/misc', () => ({ sendFeedback: (...args: any[]) => mockSendFeedback(...args) }))
jest.mock('@/utils/toast', () => ({ showToastMessage: (...args: any[]) => mockShowToastMessage(...args) }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: (...args: any[]) => mockQueueAnalyticsEvent(...args) }))
jest.mock('expo-router', () => ({ usePathname: () => '/quests' }))

import QuestRequestDialog from '@/components/quests/QuestRequestDialog'
import { useAuthStore } from '@/stores/authStore'

const submit = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByTestId('quest-request-submit'))
    await Promise.resolve()
  })
}

describe('QuestRequestDialog', () => {
  const onClose = jest.fn()
  const open = (visible = true) => <QuestRequestDialog visible={visible} onClose={onClose} search="рождество Полоцк" filters="Минск" />

  beforeEach(() => {
    jest.clearAllMocks()
    mockSendFeedback.mockResolvedValue('ok')
    useAuthStore.setState({ isAuthenticated: false, userId: null, username: '' })
  })

  it('подставляет слово поиска, не спрашивает имя и подписывает поля', async () => {
    await render(open())
    expect(screen.getByTestId('quest-request-message').props.value).toBe('рождество Полоцк')
    expect(screen.queryByTestId('quest-request-name')).toBeNull()
    expect(screen.getByText('Какой квест нужен: город, место или тема')).toBeTruthy()
    expect(screen.getByText('E-mail для ответа')).toBeTruthy()
  })

  it('шлёт текст, строку поиска, условия и страницу', async () => {
    await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-message'), 'Рождественский квест по Полоцку')
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), ' player@example.com ')
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await submit()

    expect(mockSendFeedback).toHaveBeenCalledWith(
      'Гость каталога',
      'player@example.com',
      'Просьба о квесте из каталога\nИскали: рождество Полоцк\nФильтры: Минск\n\nРождественский квест по Полоцку',
      '/quests',
    )
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockShowToastMessage).toHaveBeenCalledWith(expect.objectContaining({ text1: 'Просьба отправлена. Ответим на e-mail.' }))
    // В аналитику уходит только факт — без текста и адреса.
    expect(mockQueueAnalyticsEvent).toHaveBeenCalledWith('quest_request_sent')
    // Следующая просьба снова начинается с запроса.
    expect(screen.getByTestId('quest-request-message').props.value).toBe('рождество Полоцк')
  })

  it('вошедшего называет именем профиля', async () => {
    useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'Анна' })
    await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), 'player@example.com')
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await submit()
    expect(mockSendFeedback.mock.calls[0][0]).toBe('Анна')
  })

  it.each([
    ['', 'Заполните все поля'],
    ['не почта', 'Введите корректный e-mail'],
  ])('без верного e-mail («%s») показывает ошибку и не шлёт', async (email, text) => {
    await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), email)
    await submit()
    expect(screen.getByTestId('quest-request-error').props.children).toBe(text)
    expect(screen.getByTestId('quest-request-message').props.value).toBe('рождество Полоцк')
    expect(mockSendFeedback).not.toHaveBeenCalled()
  })

  it('отказ сервера и случайное закрытие не стирают введённое', async () => {
    mockSendFeedback.mockRejectedValue(new Error('Не удалось отправить сообщение.'))
    const view = await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-message'), 'Квест по Янтарному')
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), 'player@example.com')
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await submit()
    expect(screen.getByTestId('quest-request-error')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    await view.rerender(open(false))
    await view.rerender(open())
    expect(screen.getByTestId('quest-request-message').props.value).toBe('Квест по Янтарному')
    expect(screen.getByTestId('quest-request-email').props.value).toBe('player@example.com')
  })

  it.each([
    { isAuthenticated: false, userId: null, username: '', sender: 'Гость каталога' },
    { isAuthenticated: true, userId: '2', username: 'Ирина', sender: 'Ирина' },
  ])('отделяет черновик и согласие при переходе к $sender', async ({ sender, ...next }) => {
    useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'Анна' })
    const view = await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-message'), 'Личный черновик')
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), 'anna@example.com')
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await view.rerender(open(false))
    await view.rerender(open())
    expect(screen.getByTestId('quest-request-message').props.value).toBe('Личный черновик')
    await view.rerender(open(false))
    await act(async () => { useAuthStore.setState(next) })
    await view.rerender(open())
    expect(screen.getByTestId('quest-request-email').props.value).toBe('')
    expect(screen.getByTestId('quest-request-message').props.value).toBe('рождество Полоцк')
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), 'new@example.com')
    await submit()
    expect(mockSendFeedback).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await submit()
    expect(mockSendFeedback.mock.calls[0].slice(0, 2)).toEqual([sender, 'new@example.com'])
  })

  it('ответ прошлому владельцу не закрывает новое окно и не показывает уведомление', async () => {
    let finish!: () => void
    mockSendFeedback.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
    useAuthStore.setState({ isAuthenticated: true, userId: '1', username: 'Анна' })
    await render(open())
    await fireEvent.changeText(screen.getByTestId('quest-request-email'), 'anna@example.com')
    await fireEvent.press(screen.getByTestId('quest-request-consent'))
    await submit()
    expect(mockSendFeedback).toHaveBeenCalledTimes(1)
    await act(async () => { useAuthStore.setState({ isAuthenticated: true, userId: '2', username: 'Анна' }) })
    await fireEvent.changeText(screen.getByTestId('quest-request-message'), 'Новый текст')
    await act(async () => { finish() })
    expect(onClose).not.toHaveBeenCalled()
    expect(mockShowToastMessage).not.toHaveBeenCalled()
    expect(screen.getByTestId('quest-request-message').props.value).toBe('Новый текст')
  })

  it('код формы грузится только по нажатию', () => {
    const source = fs.readFileSync(path.join(process.cwd(), 'screens/tabs/useQuestRequest.tsx'), 'utf8')
    expect(source).toContain("import('@/components/quests/QuestRequestDialog')")
    expect(source).not.toMatch(/from '@\/components\/quests\/Quest(Request|Feedback)Dialog'/)
  })
})
