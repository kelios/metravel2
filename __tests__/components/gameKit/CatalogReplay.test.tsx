import { fireEvent, render } from '@testing-library/react-native'

import CatalogReplay from '@/components/games/CatalogReplay'
import { i18n } from '@/i18n'
import { getAdventCampaign } from '@/services/advent/loadCampaign'
import { useAdventProgressStore } from '@/stores/adventProgressStore'
import { fakeToday } from '../../advent/fakeToday'

jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => true,
}))

describe('Повтор задания в каталоге (#4284)', () => {
  afterEach(() => jest.useRealTimers())

  it.each([
    ['truefalse', 'true'],
    ['oddone', 'item-0'],
    ['order', 'item-0'],
    ['memory', 'card-0'],
    ['estimate', 'submit'],
    ['reveal', 'option-0'],
    ['thisorthat', 'left'],
    ['bracket', 'entry-0'],
    ['story', 'choice-0'],
    ['match', 'left-0'],
    ['pick', 'item-0'],
    ['scratch', 'all'],
  ])('показывает задание и действие игрока для %s', async (kind, action) => {
    fakeToday(new Date(2027, 0, 7, 12))
    const door = getAdventCampaign().doors.find(item => item.task.game?.kind === kind)
    if (!door) throw new Error(`Нет задания ${kind} в календаре`)
    const view = await render(<CatalogReplay kind={kind} />)
    expect(view.getByText(door.gift.title)).toBeTruthy()
    expect(view.getByTestId(`game-${kind}-${action}`)).toBeTruthy()
    expect(view.queryByText(/Перевод недоступен/)).toBeNull()
  })

  it.each(['unknown', 'selfcheck', 'wishlist', 'fortune', 'yearcard', 'yearshare'])(
    'пропускает неизвестную или специальную механику %s',
    async kind => {
      fakeToday(new Date(2027, 0, 7, 12))
      const view = await render(<CatalogReplay kind={kind} />)
      expect(view.toJSON()).toBeNull()
    },
  )

  it('не раскрывает секретную игру до местной полуночи 7 января', async () => {
    fakeToday(new Date(2027, 0, 6, 23, 59))
    const view = await render(<CatalogReplay kind="scratch" />)
    expect(view.toJSON()).toBeNull()
  })

  it('показывает результат после стирания без зачёта, награды и записи в адвент', async () => {
    fakeToday(new Date(2027, 0, 7, 0, 0))
    const progress = useAdventProgressStore.getState().byOwner
    const view = await render(<CatalogReplay kind="scratch" />)
    expect(view.queryByTestId('game-scratch-fortune')).toBeNull()
    expect(view.queryByTestId('catalog-replay-result')).toBeNull()
    await fireEvent.press(view.getByTestId('game-scratch-all'))
    expect(view.getByTestId('game-scratch-fortune')).toBeTruthy()
    expect(view.getByTestId('catalog-replay-result')).toBeTruthy()
    expect(view.queryByText(/засчитана|XP|Перевод недоступен/i)).toBeNull()
    expect(view.queryByTestId(/^advent-/)).toBeNull()
    expect(useAdventProgressStore.getState().byOwner).toEqual(progress)
  })

  it('берёт перевод задания и кнопки для активного языка', async () => {
    fakeToday(new Date(2026, 11, 11, 12))
    const previous = i18n.language
    try {
      await i18n.changeLanguage('en')
      const view = await render(<CatalogReplay kind="truefalse" />)
      expect(view.getByText(/In Spain, people eat 12 grapes/)).toBeTruthy()
      expect(view.getByText('True')).toBeTruthy()
      await view.unmount()
    } finally {
      await i18n.changeLanguage(previous)
    }
  })
})
