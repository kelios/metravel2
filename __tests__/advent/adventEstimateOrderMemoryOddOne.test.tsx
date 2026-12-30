import { act, fireEvent, render } from '@testing-library/react-native'

import AdventEstimateTask from '@/components/advent/tasks/AdventEstimateTask'
import AdventMemoryTask from '@/components/advent/tasks/AdventMemoryTask'
import AdventOddOneTask from '@/components/advent/tasks/AdventOddOneTask'
import AdventOrderTask from '@/components/advent/tasks/AdventOrderTask'
import { applyAdventOverlay } from '@/services/advent/applyOverlay'
import type { AdventCampaignConfig, AdventEstimateGame, AdventMemoryGame, AdventOddOneGame, AdventOrderGame } from '@/types/advent'
import {
  adventTaskGame,
} from '@/utils/advent/adventGames'
import { gameEstimateClamp as adventEstimateClamp, gameEstimateStars as adventEstimateStars, gameMemoryLayout as adventMemoryLayout, gameMemoryPairOf as adventMemoryPairOf, gameOrderShuffle as adventOrderShuffle } from '@/components/gameKit/rules'

// Игры дверец 16, 18, 20, 21 (#3553): «Угадай число», «По порядку», «Мемори», «Найдите лишнее».

jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => true,
}))

const estimate: AdventEstimateGame = {
  kind: 'estimate',
  questions: [
    { question: 'Высота?', min: 0, max: 100, step: 10, answer: 40, unit: 'м', fact: 'Факт' },
    { question: 'Год?', min: 800, max: 900, step: 1, answer: 862, unit: 'год' },
  ],
}
const order: AdventOrderGame = { kind: 'order', items: [{ label: 'А', note: 'первым' }, { label: 'Б' }, { label: 'В' }, { label: 'Г' }] }
const memory: AdventMemoryGame = {
  kind: 'memory',
  pairs: [
    { image: 'https://metravel.by/a.jpg', label: 'Лида', link: '/travels/a' },
    { image: 'https://metravel.by/b.jpg', label: 'Мир' },
  ],
}
const oddone: AdventOddOneGame = {
  kind: 'oddone',
  rounds: [
    { items: ['Мак', 'Майонез', 'Мёд'], odd: 1, hint: 'Для оливье' },
    { items: ['Лук', 'Изюм', 'Вода'], odd: 0, hint: 'Для драников' },
  ],
}

describe('логика игр #3553', () => {
  it('шкала: в пределах и на шаге; снежинки по доле ошибки от размаха', () => {
    const q = estimate.questions[0]!
    expect(adventEstimateClamp(q, 43)).toBe(40)
    expect(adventEstimateClamp(q, -5)).toBe(0)
    expect(adventEstimateClamp(q, 250)).toBe(100)
    expect(adventEstimateStars(q, 40)).toBe(3)
    expect(adventEstimateStars(q, 50)).toBe(2)
    expect(adventEstimateStars(q, 90)).toBe(1)
  })

  it('порядок перемешан детерминированно и не совпадает с верным', () => {
    const labels = ['a', 'b', 'c', 'd', 'e', 'f']
    const shuffled = adventOrderShuffle(labels)
    expect([...shuffled].sort()).toEqual([0, 1, 2, 3, 4, 5])
    expect(shuffled).not.toEqual([0, 1, 2, 3, 4, 5])
    expect(adventOrderShuffle(labels)).toEqual(shuffled)
  })

  it('мемори: у пары i карточки 2i и 2i+1, раскладка — перестановка без колонки «все названия»', () => {
    const pairs = ['Лида', 'Мир', 'Несвиж', 'Гродно'].map((label) => ({ image: `https://metravel.by/${label}.jpg`, label }))
    const layout = adventMemoryLayout(pairs)
    expect([...layout].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(adventMemoryLayout(pairs)).toEqual(layout)
    // В сетке из двух колонок левая колонка — чётные позиции: там не одни названия и не одни фото.
    const leftParities = new Set(layout.filter((_, position) => position % 2 === 0).map((card) => card % 2))
    expect(leftParities.size).toBe(2)
    expect(adventMemoryPairOf(5)).toBe(2)
  })

  it('битые игры уходят в запасной type', () => {
    expect(adventTaskGame({ type: 'open', text: 't', game: { ...estimate, questions: [{ ...estimate.questions[0]!, max: 0 }] } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: { ...oddone, rounds: [{ items: ['a'], odd: 3, hint: 'h' }] } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: { kind: 'order', items: [{ label: 'a' }] } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: memory })).toBe(memory)
  })

  it('перевод: вопросы, пункты, пары и ряды по индексу; ответы и картинки из RU', () => {
    const door = (day: number, game: AdventCampaignConfig['doors'][number]['task']['game']) => ({
      day,
      date: `2026-12-0${day}`,
      kind: 'content' as const,
      gift: { title: 'g', text: 'g' },
      task: { type: 'open' as const, text: 't', game },
      reward: { xp: 10 },
    })
    const config: AdventCampaignConfig = { year: 2026, start: '2026-12-01', end: '2026-12-04', doors: [door(1, estimate), door(2, order), door(3, memory), door(4, oddone)] }
    const translated = applyAdventOverlay(config, {
      locale: 'en',
      year: 2026,
      doors: {
        '1': { task: { game: { questions: [{ question: 'Height?', unit: 'm', fact: 'Fact' }] } } },
        '2': { task: { game: { entries: [{ label: 'A', note: 'one' }] } } },
        '3': { task: { game: { entries: [{ label: 'Lida' }] } } },
        '4': { task: { game: { rounds: [{ items: ['Poppy', 'Mayo', 'Honey'], hint: 'Olivier' }, { items: ['Onion', ''], hint: 'x' }] } } },
      },
    })
    const e = translated.doors[0]?.task.game as AdventEstimateGame
    expect(e.questions[0]).toMatchObject({ question: 'Height?', unit: 'm', answer: 40 })
    expect((translated.doors[1]?.task.game as AdventOrderGame).items[0]).toEqual({ label: 'A', note: 'one' })
    expect((translated.doors[2]?.task.game as AdventMemoryGame).pairs[0]).toMatchObject({ label: 'Lida', image: 'https://metravel.by/a.jpg' })
    const o = translated.doors[3]?.task.game as AdventOddOneGame
    expect(o.rounds[0]).toEqual({ items: ['Poppy', 'Mayo', 'Honey'], odd: 1, hint: 'Olivier' })
    expect(o.rounds[1]?.items).toEqual(['Лук', 'Изюм', 'Вода'])
  })
})

describe('компоненты игр #3553', () => {
  it('угадай число: кнопки двигают значение, ответ показывает верное число, зачёт после последнего', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventEstimateTask game={estimate} onComplete={onComplete} />)
    expect(screen.getByTestId('advent-estimate-value').props.children).toBe('50 м')
    await fireEvent.press(screen.getByTestId('advent-estimate-minus'))
    expect(screen.getByTestId('advent-estimate-value').props.children).toBe('40 м')
    await fireEvent.press(screen.getByTestId('advent-estimate-submit'))
    expect(screen.getByText('Верный ответ: 40 м')).toBeTruthy()
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-estimate-next'))
    expect(screen.getByTestId('advent-estimate-value').props.children).toBe('850 год')
    await fireEvent.press(screen.getByTestId('advent-estimate-submit'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('advent-estimate-celebration')).toBeTruthy()
  })

  it('угадай число: нажатие по шкале — native locationX, web MouseEvent от рамки, клавиатура без координат не сбивает', async () => {
    const screen = await render(<AdventEstimateTask game={estimate} onComplete={jest.fn()} />)
    const track = screen.getByTestId('advent-estimate-track')
    const value = () => screen.getByTestId('advent-estimate-value').props.children
    await fireEvent(track, 'layout', { nativeEvent: { layout: { width: 200, height: 44, x: 0, y: 0 } } })
    await fireEvent.press(track, { nativeEvent: { locationX: 60 } })
    expect(value()).toBe('30 м')
    // RN-web: onPress получает DOM MouseEvent — clientX без locationX (RNTL по умолчанию шлёт locationX: 0).
    await fireEvent.press(track, { nativeEvent: { locationX: undefined, clientX: 150 }, currentTarget: { getBoundingClientRect: () => ({ left: 10 }) } })
    expect(value()).toBe('70 м')
    await fireEvent.press(track, { nativeEvent: { locationX: undefined } })
    expect(value()).toBe('70 м')
    // Прод 01.12 (#3553): PressResponder RN-web зовёт onPress, когда currentTarget уже null —
    // координату даёт offsetX DOM-события от самой шкалы.
    await fireEvent.press(track, { nativeEvent: { locationX: undefined, offsetX: 20, clientX: 999 }, currentTarget: null })
    expect(value()).toBe('10 м')
    // Enter на шкале в RN-web: сырой KeyboardEvent без nativeEvent — без исключения и без сдвига.
    await fireEvent(track, 'press', { key: 'Enter' })
    expect(value()).toBe('10 м')
  })

  it('по порядку: промах мягкий, верный порядок — зачёт', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventOrderTask game={order} onComplete={onComplete} />)
    await fireEvent.press(screen.getByTestId('advent-order-item-2'))
    expect(screen.getByTestId('advent-order-miss')).toBeTruthy()
    for (const index of [0, 1, 2, 3]) await fireEvent.press(screen.getByTestId(`advent-order-item-${index}`))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('первым')).toBeTruthy()
    expect(screen.getByTestId('advent-order-celebration')).toBeTruthy()
  })

  it('мемори: неверная пара закрывается, найденные остаются, все пары — зачёт и ссылки', async () => {
    jest.useFakeTimers()
    const onComplete = jest.fn()
    const onOpenLink = jest.fn()
    const screen = await render(<AdventMemoryTask game={memory} onComplete={onComplete} onOpenLink={onOpenLink} />)
    await fireEvent.press(screen.getByTestId('advent-memory-card-0'))
    await fireEvent.press(screen.getByTestId('advent-memory-card-2'))
    expect(screen.getByLabelText('Фото: Мир')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(1000)
    })
    expect(screen.queryByLabelText('Фото: Мир')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-memory-card-0'))
    await fireEvent.press(screen.getByTestId('advent-memory-card-1'))
    await fireEvent.press(screen.getByTestId('advent-memory-card-2'))
    await fireEvent.press(screen.getByTestId('advent-memory-card-3'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId('advent-memory-link-0'))
    expect(onOpenLink).toHaveBeenCalledWith('/travels/a')
    jest.useRealTimers()
  })

  it('мемори: открытая неверная пара не оставляет таймер после размонтирования', async () => {
    jest.useFakeTimers()
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout')
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout')
    try {
      const screen = await render(<AdventMemoryTask game={memory} onComplete={jest.fn()} onOpenLink={jest.fn()} />)
      await fireEvent.press(screen.getByTestId('advent-memory-card-0'))
      await fireEvent.press(screen.getByTestId('advent-memory-card-2'))
      // Третья карточка, пока пара открыта, игнорируется.
      await fireEvent.press(screen.getByTestId('advent-memory-card-1'))
      expect(screen.queryByText('Лида')).toBeNull()
      const mismatch = setTimeoutSpy.mock.calls.findIndex((call) => call[1] === 900)
      expect(mismatch).toBeGreaterThanOrEqual(0)
      const timer = setTimeoutSpy.mock.results[mismatch]?.value
      await screen.unmount()
      expect(clearTimeoutSpy).toHaveBeenCalledWith(timer)
    } finally {
      setTimeoutSpy.mockRestore()
      clearTimeoutSpy.mockRestore()
      jest.useRealTimers()
    }
  })

  it('найдите лишнее: промах подсказывает, верный — пояснение, все ряды — зачёт', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventOddOneTask game={oddone} onComplete={onComplete} guest />)
    await fireEvent.press(screen.getByTestId('advent-oddone-item-0'))
    expect(screen.getByTestId('advent-oddone-miss')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-oddone-item-1'))
    expect(screen.getByText('Для оливье')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-oddone-next'))
    await fireEvent.press(screen.getByTestId('advent-oddone-item-0'))
    await fireEvent.press(screen.getByTestId('advent-oddone-next'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/засчитана/)).toBeNull()
  })
})
