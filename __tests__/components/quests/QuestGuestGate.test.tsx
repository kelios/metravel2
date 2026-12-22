import { StyleSheet } from 'react-native'

import { fireEvent, render } from '@testing-library/react-native'

import QuestGuestGate from '@/components/quests/QuestGuestGate'

// Regression guard for the design-system unification: the three actions must stay
// real, pressable buttons (migrated from ad-hoc Pressable to the canonical ui/Button)
// and keep firing their callbacks.
describe('QuestGuestGate', () => {
  const setup = async () => {
    const onLogin = jest.fn()
    const onRegister = jest.fn()
    const onDismiss = jest.fn()
    const utils = await render(
      <QuestGuestGate
        passedCount={3}
        onLogin={onLogin}
        onRegister={onRegister}
        onDismiss={onDismiss}
      />,
    )
    return { ...utils, onLogin, onRegister, onDismiss }
  }

  it('renders login, register and dismiss actions as buttons', async () => {
    const { getByTestId } = await setup()

    const login = getByTestId('quest-guest-gate-login')
    const register = getByTestId('quest-guest-gate-register')
    const dismiss = getByTestId('quest-guest-gate-dismiss')

    expect(login.props.accessibilityRole).toBe('button')
    expect(register.props.accessibilityRole).toBe('button')
    expect(dismiss.props.accessibilityRole).toBe('button')
  })

  // Три подписи в ряд телефона не помещались ни в одной кириллической локали и вставали
  // столбиком (#5313): редкое «Вернуться к пройденным точкам» стоит отдельной строкой по
  // ширине подписи, в ряду — пара «регистрация / вход».
  it('ставит пару «регистрация / вход» в один ряд, возврат — отдельной строкой над ней', async () => {
    const { getByTestId } = await setup()
    const row = getByTestId('quest-guest-gate-login').parent

    expect(StyleSheet.flatten(row?.props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap' })
    expect(row?.children.map((child) => (typeof child === 'string' ? child : child.props.testID))).toEqual([
      'quest-guest-gate-register',
      'quest-guest-gate-login',
    ])
    const dismiss = getByTestId('quest-guest-gate-dismiss')
    expect(dismiss.parent).toBe(row?.parent)
    expect(StyleSheet.flatten(dismiss.props.style)).toMatchObject({ alignSelf: 'flex-start', maxWidth: '100%' })
    expect(StyleSheet.flatten(dismiss.props.style).width).toBeUndefined()
  })

  // Финал квеста — уже карточка с полями: вложенная рамка гейта отнимала у ряда 42 px, и на
  // телефоне 320 пара «регистрация / вход» вставала столбиком (#5313, приёмка второго захода).
  it('embedded: без своей рамки, полей и внешних отступов — ряд кнопок во всю ширину панели', async () => {
    const { getByTestId } = await render(
      <QuestGuestGate passedCount={3} onLogin={jest.fn()} onRegister={jest.fn()} onDismiss={jest.fn()} embedded testID="gate" />,
    )
    expect(StyleSheet.flatten(getByTestId('gate').props.style)).toMatchObject({ margin: 0, padding: 0, borderWidth: 0 })

    const standalone = await render(
      <QuestGuestGate passedCount={3} onLogin={jest.fn()} onRegister={jest.fn()} onDismiss={jest.fn()} testID="card" />,
    )
    expect(StyleSheet.flatten(standalone.getByTestId('card').props.style)).toMatchObject({ margin: 16, padding: 20, borderWidth: 1 })
  })

  it('fires the matching callback for each action', async () => {
    const { getByTestId, onLogin, onRegister, onDismiss } = await setup()

    await fireEvent.press(getByTestId('quest-guest-gate-login'))
    expect(onLogin).toHaveBeenCalledTimes(1)

    await fireEvent.press(getByTestId('quest-guest-gate-register'))
    expect(onRegister).toHaveBeenCalledTimes(1)

    await fireEvent.press(getByTestId('quest-guest-gate-dismiss'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
