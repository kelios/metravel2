// #5350: чтения `DESIGN_TOKENS.colors.*` переведены на `useThemedColors()`. На
// web обе записи обязаны остаться одной и той же CSS-переменной — тогда перевод
// меняет только native, где статичный токен был литералом светлой палитры.

// Токены, чтения которых #5350 перевёл с `DESIGN_TOKENS.colors` на тему.
const MIGRATED_TOKENS = [
  'overlay',
  'overlayLight',
  'surfaceAlpha40',
  'brand',
  'brandAlpha30',
  'brandAlpha40',
  'textOnPrimary',
  'textMuted',
  'danger',
  'warning',
  'success',
] as const

type Token = (typeof MIGRATED_TOKENS)[number]
type Snapshot = Record<'token' | 'light' | 'dark', Record<Token, string>>

/**
 * Значения снимаются внутри изолированного реестра: `Platform` в модуле читается
 * лениво, и вызов `getThemedColors()` после выхода из `isolateModules` увидел бы
 * платформу основного реестра.
 */
const snapshotFor = (os: 'web' | 'ios'): Snapshot => {
  let snapshot: Snapshot | null = null
  jest.isolateModules(() => {
    const { Platform } = require('react-native')
    Platform.OS = os
    const { DESIGN_TOKENS, getThemedColors } = require('@/constants/designSystem')
    const pick = (source: Record<string, unknown>) =>
      Object.fromEntries(MIGRATED_TOKENS.map((token) => [token, String(source[token])])) as Record<Token, string>
    snapshot = {
      token: pick(DESIGN_TOKENS.colors),
      light: pick(getThemedColors(false)),
      dark: pick(getThemedColors(true)),
    }
  })
  return snapshot as unknown as Snapshot
}

/** Имя CSS-переменной без запасного значения: `var(--color-brand-30, #…)` → `--color-brand-30`. */
const cssVariableName = (value: string) => /^var\(\s*(--[\w-]+)/.exec(value)?.[1] ?? null

describe('тематический цвет против статичного токена (#5350)', () => {
  const web = snapshotFor('web')
  const native = snapshotFor('ios')

  it.each(MIGRATED_TOKENS)('web: %s — та же CSS-переменная в обеих темах', (token) => {
    const variable = cssVariableName(web.token[token])

    expect(variable).toMatch(/^--color-/)
    expect(cssVariableName(web.light[token])).toBe(variable)
    expect(cssVariableName(web.dark[token])).toBe(variable)
  })

  it.each(MIGRATED_TOKENS)('native: %s — в светлой теме тот же литерал, в тёмной другой', (token) => {
    expect(native.token[token]).not.toContain('var(')
    expect(native.light[token]).toBe(native.token[token])
    expect(native.dark[token]).not.toBe(native.token[token])
  })
})
