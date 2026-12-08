import { fireEvent, render, waitFor } from '@testing-library/react-native'
import PasswordRecoveryForm from '@/components/auth/PasswordRecoveryForm'

const sendLabel = 'Отправить ссылку'

describe('PasswordRecoveryForm', () => {
  it('does not request on opening, missing or malformed email, or returning to sign-in', async () => {
    const requestReset = jest.fn()
    const onBack = jest.fn()
    const form = await render(<PasswordRecoveryForm initialEmail="" requestReset={requestReset} onBack={onBack} />)
    expect(requestReset).not.toHaveBeenCalled()
    await fireEvent.press(form.getByRole('button', { name: sendLabel }))
    await waitFor(() => {
      expect(form.getByText('Введите email адрес')).toBeTruthy()
      expect(form.getByLabelText('Email').props['aria-invalid']).toBe(true)
    })
    await fireEvent.changeText(form.getByLabelText('Email'), 'qa')
    await fireEvent.press(form.getByRole('button', { name: sendLabel }))
    await waitFor(() => expect(form.getByText(/корректный email/i)).toBeTruthy())
    await fireEvent.press(form.getByRole('button', { name: 'Вернуться ко входу' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(requestReset).not.toHaveBeenCalled()
  })

  it('shows one neutral localized message and does not show raw outcome text', async () => {
    const requestReset = jest.fn().mockResolvedValue({ ok: true, message: 'Fixture response text' })
    const form = await render(<PasswordRecoveryForm initialEmail=" reader@example.com " requestReset={requestReset} onBack={jest.fn()} />)
    await fireEvent.press(form.getByRole('button', { name: sendLabel }))
    await waitFor(() => expect(form.getByText(/Если аккаунт с такой почтой существует/i)).toBeTruthy())
    expect(form.queryByText('Fixture response text')).toBeNull()
    expect(requestReset).toHaveBeenCalledWith('reader@example.com')
  })
})
