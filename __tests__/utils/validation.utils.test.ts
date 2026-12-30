import {
  loginSchema,
  setNewPasswordSchema,
} from '@/utils/validation'

// Набор unit-тестов для yup-схем и вспомогательных функций в utils/validation.ts

const resolveSchema = async (schema: any): Promise<any> =>
  typeof schema === 'function' ? await schema() : schema

const expectValidationError = async (schema: any, data: any, path: string, message: string) => {
  const resolved = await resolveSchema(schema)
  await expect(resolved.validate(data)).rejects.toMatchObject({
    path,
    errors: expect.arrayContaining([message]),
  })
}

describe('utils/validation - yup schemas', () => {

  describe('loginSchema', () => {
    it('accepts valid login data', async () => {
      const data = { email: 'user@example.com', password: 'secret' }
      await expect((await loginSchema()).validate(data)).resolves.toMatchObject(data)
    })

    it('rejects missing email and password', async () => {
      await expectValidationError(loginSchema, { email: '', password: 'secret' }, 'email', 'Email обязателен')
      await expectValidationError(loginSchema, { email: 'user@example.com', password: '' }, 'password', 'Пароль обязателен')
    })
  })

  describe('setNewPasswordSchema', () => {
    it('accepts valid new password', async () => {
      const data = { password: 'Aa123456', confirmPassword: 'Aa123456' }
      await expect((await setNewPasswordSchema()).validate(data)).resolves.toMatchObject(data)
    })

    it('rejects weak password and mismatched confirmation', async () => {
      await expectValidationError(
        setNewPasswordSchema,
        { password: 'short', confirmPassword: 'short' },
        'password',
        'Пароль должен содержать минимум 8 символов',
      )

      await expectValidationError(
        setNewPasswordSchema,
        { password: 'password', confirmPassword: 'password' },
        'password',
        'Пароль должен содержать хотя бы одну заглавную букву, одну строчную букву и одну цифру',
      )

      await expectValidationError(
        setNewPasswordSchema,
        { password: 'Aa123456', confirmPassword: 'different' },
        'confirmPassword',
        'Пароли не совпадают',
      )
    })
  })
})
