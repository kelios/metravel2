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

type Rule = { pattern: RegExp; text: (match: RegExpExecArray) => string }

const DJANGO_PASSWORD_RULES: readonly Rule[] = [
  // MinimumLengthValidator (ngettext: character/characters)
  {
    pattern: /^this password is too short\. it must contain at least (\d+) characters?\.?$/i,
    text: (match) => i18nT('errorsStatic:api.auth.passwordTooShort', { value1: formatInteger(Number(match[1])) }),
  },
  // CommonPasswordValidator
  { pattern: /^this password is too common\.?$/i, text: () => i18nT('errorsStatic:api.auth.passwordTooCommon') },
  // NumericPasswordValidator
  { pattern: /^this password is entirely numeric\.?$/i, text: () => i18nT('errorsStatic:api.auth.passwordEntirelyNumeric') },
  // UserAttributeSimilarityValidator: "The password is too similar to the name."
  { pattern: /^the password is too similar to the .+$/i, text: () => i18nT('errorsStatic:api.auth.passwordTooSimilar') },
]

const localizeOne = (message: string): string => {
  for (const rule of DJANGO_PASSWORD_RULES) {
    const match = rule.pattern.exec(message)
    if (match) return rule.text(match)
  }
  return i18nT('errorsStatic:api.auth.passwordRequirements')
}

const toMessages = (value: unknown): string[] => {
  const list = Array.isArray(value) ? value : [value]
  return list
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

/**
 * Все причины из поля `password` тела 400 в локали пользователя, без повторов.
 * Поля нет или оно пустое — пустой список.
 */
export const localizePasswordErrors = (body: unknown): string[] => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return []
  const localized = toMessages((body as Record<string, unknown>).password).map(localizeOne)
  return Array.from(new Set(localized))
}

/** Причины отказа пароля одной строкой (каждая с новой строки) либо `null`. */
export const describePasswordRejection = (body: unknown): string | null => {
  const reasons = localizePasswordErrors(body)
  return reasons.length > 0 ? reasons.join('\n') : null
}
