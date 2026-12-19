/**
 * #4371: ручное раскрытие каталога `/quests` и перенос фокуса после последней
 * порции «Показать ещё». Бюджет автораскрытия проверяет тест панели каталога.
 */
import { focusQuestGridItem, nextManualRevealCount } from '@/screens/tabs/questGridReveal'

describe('questGridReveal', () => {
  it('grows manually by one page and stops at the slice', () => {
    expect(nextManualRevealCount(48, 100, 24)).toBe(72)
    expect(nextManualRevealCount(100, 100, 24)).toBe(100)
  })

  describe('focusQuestGridItem', () => {
    afterEach(() => { document.body.innerHTML = '' })

    const grid = (count: number) => {
      const node = document.createElement('div')
      for (let index = 0; index < count; index += 1) {
        const card = document.createElement('div')
        const link = document.createElement('a')
        link.href = `/quests/1/q-${index}`
        link.dataset.testid = `quest-card-q-${index}`
        card.append(link)
        node.append(card)
      }
      document.body.append(node)
      return node
    }

    it('moves keyboard focus to the link of the first revealed card', () => {
      const node = grid(54)
      expect(focusQuestGridItem(node, 48)).toBe(true)
      expect(document.activeElement?.getAttribute('data-testid')).toBe('quest-card-q-48')
    })

    it('is a no-op outside the DOM and for a missing card', () => {
      expect(focusQuestGridItem({}, 0)).toBe(false)
      expect(focusQuestGridItem(null, 0)).toBe(false)
      expect(focusQuestGridItem(grid(2), 5)).toBe(false)
      expect(document.activeElement).toBe(document.body)
    })
  })
})
