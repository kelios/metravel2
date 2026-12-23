// utils/passwordValidationErrors.ts
// #4237: причины отказа пароля от бэкенда.
//
// С #4232 регистрация и смена пароля по ссылке проверяют пароль Django
// `validate_password` и отвечают `400 {"password": ["…", …]}`. Валидаторы
// (`settings.AUTH_PASSWORD_VALIDATORS`) — закрытый набор из четырёх стандартных,
// а сервер работает с `LANGUAGE_CODE = 'en-us'`, поэтому тексты приходят
// по-английски. Сырую строку сервера пользователю не показываем (#1946): каждая
// известная формулировка выбирает собственный ключ приложения, а незнакомая —
// общее «пароль не соответствует требованиям», чтобы отказ всё равно читался как
// претензия к паролю, а не как сбой.

import { formatInteger } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'

export type PasswordRejectionReason =
  | { kind: 'tooShort'; minimum: number }
  | { kind: 'tooCommon' | 'entirelyNumeric' | 'tooSimilar' | 'requirements' }

const parseOne = (message: string): PasswordRejectionReason => {
  const minimum = /^this password is too short\. it must contain at least (\d+) characters?\.?$/i.exec(message)
  if (minimum) {
    const value = Number(minimum[1])
    return Number.isSafeInteger(value) && value > 0 ? { kind: 'tooShort', minimum: value } : { kind: 'requirements' }
  }
  if (/^this password is too common\.?$/i.test(message)) return { kind: 'tooCommon' }
  if (/^this password is entirely numeric\.?$/i.test(message)) return { kind: 'entirelyNumeric' }
  if (/^the password is too similar to the .+$/i.test(message)) return { kind: 'tooSimilar' }
  return { kind: 'requirements' }
}

const localizeOne = (reason: PasswordRejectionReason): string => {
  switch (reason.kind) {
    case 'tooShort': return i18nT('errorsStatic:api.auth.passwordTooShort', { value1: formatInteger(reason.minimum) })
    case 'tooCommon': return i18nT('errorsStatic:api.auth.passwordTooCommon')
    case 'entirelyNumeric': return i18nT('errorsStatic:api.auth.passwordEntirelyNumeric')
    case 'tooSimilar': return i18nT('errorsStatic:api.auth.passwordTooSimilar')
    default: return i18nT('errorsStatic:api.auth.passwordRequirements')
  }
}

const toMessages = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : [value]
  return list
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export const parsePasswordRejection = (value: unknown): PasswordRejectionReason[] =>
  toMessages(value).map(parseOne)

export const formatPasswordRejection = (reasons: readonly PasswordRejectionReason[]): string[] =>
  Array.from(new Set(reasons.map(localizeOne)))

/** Все причины из поля `password` тела 400 в локали пользователя, без повторов. */
export const localizePasswordErrors = (body: unknown): string[] => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return []
  return formatPasswordRejection(parsePasswordRejection((body as Record<string, unknown>).password))
}

/** Причины отказа пароля одной строкой (каждая с новой строки) либо `null`. */
export const describePasswordRejection = (body: unknown): string | null => {
  const reasons = localizePasswordErrors(body)
  return reasons.length > 0 ? reasons.join('\n') : null
}
