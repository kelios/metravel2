import { act, renderHook, waitFor } from '@testing-library/react-native'
import { useYupForm } from '@/hooks/useYupForm'
import { registrationEmailSchema } from '@/utils/validation'

describe('useYupForm rejected submission feedback', () => {
  it('keeps invalid messages until the actual schema accepts each correction', async () => {
    const onInvalidSubmit = jest.fn()
    const onSubmit = jest.fn()
    const { result } = await renderHook(() => useYupForm({
      initialValues: { email: '', password: '' },
      validationSchema: registrationEmailSchema,
      onInvalidSubmit,
      onSubmit,
      revalidateInvalidOnChange: true,
    }))
    await act(async () => { await result.current.handleSubmit() })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onInvalidSubmit).toHaveBeenCalledWith({
      email: expect.stringMatching(/обязател/i),
      password: expect.stringMatching(/обязател/i),
    })
    expect(result.current.touched).toEqual({ email: true, password: true })

    await act(() => {
      result.current.handleChange('email')('qa@')
      result.current.handleChange('password')('abc')
    })
    await waitFor(() => {
      expect(result.current.errors.email).toMatch(/корректный email/i)
      expect(result.current.errors.password).toMatch(/8 символов/i)
    })
    await act(() => result.current.handleChange('email')('test-reader@example.com'))
    await waitFor(() => expect(result.current.errors.email).toBeUndefined())
    expect(result.current.errors.password).toMatch(/8 символов/i)
    await act(() => result.current.handleChange('password')('synthetic2026'))
    await waitFor(() => expect(result.current.errors.password).toMatch(/заглав/i))
    await act(() => result.current.handleChange('password')('Synthetic2026'))
    await waitFor(() => expect(result.current.errors.password).toBeUndefined())
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does not change existing consumers that clear an error on edit', async () => {
    const { result } = await renderHook(() => useYupForm({
      initialValues: { email: '', password: '' },
      validationSchema: registrationEmailSchema,
      onSubmit: jest.fn(),
    }))
    await act(async () => { await result.current.handleSubmit() })
    expect(result.current.errors.email).toBeTruthy()
    await act(() => result.current.handleChange('email')('qa'))
    expect(result.current.errors.email).toBeUndefined()
  })
})
