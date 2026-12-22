/**
 * Плашка тематической подборки на обложке карточки квеста (#5287).
 *
 * Она вставала в правый стек статусов вторым рядом и при длинной подписи
 * («Рождество и Новый год») занимала правую половину кадра 358×238 — закрывала
 * башню Фары в Гродно и телевышку в Гомеле. Подборка — не статус: её место в
 * левом нижнем углу кадра, вне стеков.
 */
import { Platform } from 'react-native'

import { getThemedColors } from '@/constants/designSystem'
import { getStyles } from '@/screens/tabs/QuestsScreen.styles'

type Box = { top?: unknown; right?: unknown; bottom?: unknown; left?: unknown; maxWidth?: unknown; position?: unknown }

describe.each(['web', 'ios', 'android'] as const)('quest card theme badge placement on %s', (os) => {
  const original = Platform.OS
  beforeAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: os }) })
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: original }) })

  it.each([320, 390, 1440])('sits in the bottom-left corner of the cover at %ipx, outside the status stacks', (width) => {
    const styles = getStyles(getThemedColors(false), width)
    const theme = styles.questCardThemeBadge as Box

    expect(theme.position).toBe('absolute')
    expect(typeof theme.bottom).toBe('number')
    expect(typeof theme.left).toBe('number')
    // Ни верхнего ряда, ни правого стека: верх и середина кадра открыты.
    expect(theme.top).toBeUndefined()
    expect(theme.right).toBeUndefined()
    // Длинная подпись не выходит за кадр.
    expect(theme.maxWidth).toBe('85%')

    // Статусы остаются в правом верхнем стеке.
    for (const status of [styles.questCardDifficultyBadge, styles.questCardKidsBadge, styles.questCardBikeBadge, styles.questCardTicketBadge] as Box[]) {
      expect(typeof status.top).toBe('number')
      expect(typeof status.right).toBe('number')
      expect(status.bottom).toBeUndefined()
    }
  })
})
