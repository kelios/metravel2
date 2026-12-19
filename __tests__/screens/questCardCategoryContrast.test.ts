import { Platform } from 'react-native'
import { getThemedColors } from '@/constants/designSystem'
import { getStyles } from '@/screens/tabs/QuestsScreen.styles'

// #3367 держал контраст подписей поверх обложки собственной подложкой. С 12.12.2026
// подписи (город, название, первопроходец) сняты с кадра и стоят в блоке под фото на
// `colors.surface` — контраст теперь задаёт пара токенов темы, а не картинка. Мелкий
// текст (11–12 px) обязан держать AA 4.5:1 в светлой и тёмной теме на любой ширине.

const hexLuminance = (hex: string) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  expect(m).not.toBeNull()
  return [1, 2, 3].reduce((sum, i, idx) => {
    const v = parseInt(m![i], 16) / 255
    const lin = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    return sum + [0.2126, 0.7152, 0.0722][idx] * lin
  }, 0)
}
const contrast = (a: string, b: string) => {
  const [l1, l2] = [hexLuminance(a), hexLuminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

describe.each([false, true])('quest card captions under the photo (dark=%s)', (isDark) => {
  const original = Platform.OS
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' }) })
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: original }) })

  it.each([390, 1440])('city, title and pioneer captions keep AA on the card surface at %ipx', (width) => {
    const colors = getThemedColors(isDark)
    const styles = getStyles(colors, width)
    const surface = String(styles.questCardDetails.backgroundColor)
    expect(surface).toBe(String(colors.surface))

    for (const caption of [styles.questCardCategory, styles.questCardTitle, styles.questCardPioneerText]) {
      // Никаких подложек поверх кадра: текст лежит прямо на поверхности карточки.
      expect((caption as { backgroundColor?: unknown }).backgroundColor).toBeUndefined()
      expect(contrast(String(caption.color), surface)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

// #4372: бейдж «для детей» лежал белым 11 px на литерале rgba(239,108,0,0.95) — 3,08:1.
// Пара токенов `kidsBadge` / `textOnDark` одна на обе темы: фото под ним не темизируется.
describe.each([false, true])('kids badge on the quest cover (dark=%s)', (isDark) => {
  const original = Platform.OS
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' }) })
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: original }) })

  it.each([390, 1440])('keeps AA between the badge text and its fill at %ipx', (width) => {
    const colors = getThemedColors(isDark)
    const styles = getStyles(colors, width)
    expect(styles.questCardKidsBadge.backgroundColor).toBe(colors.kidsBadge)
    expect(styles.questCardKidsText.color).toBe(colors.textOnDark)
    expect(contrast(String(styles.questCardKidsText.color), String(styles.questCardKidsBadge.backgroundColor))).toBeGreaterThanOrEqual(4.5)
  })
})
