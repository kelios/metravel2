import { act, fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { adventLocalDraftKey } from '@/components/advent/tasks/useAdventLocalDraft'

import AdventScratchTask from '@/components/advent/tasks/AdventScratchTask'
import AdventYearCardTask from '@/components/advent/tasks/AdventYearCardTask'
import AdventYearShareTask from '@/components/advent/tasks/AdventYearShareTask'
import { applyAdventOverlay } from '@/services/advent/applyOverlay'
import type { AdventCampaignConfig, AdventScratchGame, AdventYearCardGame } from '@/types/advent'
import { adventTaskCreditsOnOpen, adventTaskGame } from '@/utils/advent/adventGames'
import { SCRATCH_COLUMNS as ADVENT_SCRATCH_COLUMNS, SCRATCH_ROWS as ADVENT_SCRATCH_ROWS, gameScratchCells as adventScratchCells } from '@/components/gameKit/rules'

// Игры дверец 22, 24, 27 (#3554): «Открытка года», «Итоги года», «Сотри иней».

jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => true,
}))
jest.mock('@/context/AuthContext', () => ({
  useAuth: (select: (auth: { userId: string }) => unknown) => select({ userId: 'u1' }),
}))
jest.mock('@/components/advent/tasks/AdventGameShare', () => {
  const React = require('react')
  const { Text } = require('react-native')
  return { __esModule: true, default: ({ title, subtitle }: { title: string; subtitle?: string }) => React.createElement(Text, { testID: 'game-share' }, `${title}|${subtitle ?? ''}`) }
})
let mockYearDone: ((reason: 'shared' | 'empty') => void) | undefined
jest.mock('@/components/advent/AdventYearInReviewCard', () => {
  const React = require('react')
  const { Pressable, Text } = require('react-native')
  return {
    __esModule: true,
    default: ({ onDone }: { onDone?: (reason: 'shared' | 'empty') => void }) => {
      mockYearDone = onDone
      return React.createElement(Pressable, { testID: 'yir-share', onPress: () => onDone?.('shared') }, React.createElement(Text, null, 'card'))
    },
  }
})

const share = { year: 2026 }
const yearcard: AdventYearCardGame = {
  kind: 'yearcard',
  title: 'Мой год',
  prompts: [
    { prompt: 'Время', options: ['Зимой', 'Летом'] },
    { prompt: 'Место', options: ['Горы', 'Озёра'] },
  ],
  link: '/travel/new?mode=note',
  linkLabel: 'Написать заметку',
}
const scratch: AdventScratchGame = { kind: 'scratch', items: Array.from({ length: 12 }, (_, index) => `Месяц ${index + 1}`) }

describe('логика #3554', () => {
  it('след на инее: ячейка под точкой и соседи крестом, вне рамки — пусто', () => {
    expect(adventScratchCells(0, 0, 80, 50).sort((a, b) => a - b)).toEqual([0, 1, ADVENT_SCRATCH_COLUMNS])
    const center = adventScratchCells(45, 25, 80, 50)
    expect(center).toContain(2 * ADVENT_SCRATCH_COLUMNS + 4)
    expect(center).toHaveLength(5)
    expect(adventScratchCells(Number.NaN, 0, 80, 50)).toEqual([])
    expect(adventScratchCells(10, 10, 0, 50)).toEqual([])
    expect(Math.max(...adventScratchCells(79, 49, 80, 50))).toBe(ADVENT_SCRATCH_COLUMNS * ADVENT_SCRATCH_ROWS - 1)
  })

  it('игры #3554 — не «открытием»; битая открытка уходит в type', () => {
    expect(adventTaskCreditsOnOpen({ type: 'open', text: 't', game: { kind: 'yearshare' } })).toBe(false)
    expect(adventTaskGame({ type: 'open', text: 't', game: { ...yearcard, prompts: [{ prompt: 'x', options: ['один'] }] } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: scratch })).toBe(scratch)
  })

  it('перевод открытки: заголовок, вопросы и варианты целиком; ссылка из RU', () => {
    const config: AdventCampaignConfig = {
      year: 2026,
      start: '2026-12-01',
      end: '2026-12-01',
      doors: [{ day: 1, date: '2026-12-01', kind: 'creative', gift: { title: 'g', text: 'g' }, task: { type: 'route', text: 't', game: yearcard }, reward: { xp: 10 } }],
    }
    const translated = applyAdventOverlay(config, {
      locale: 'en',
      year: 2026,
      doors: { '1': { task: { game: { title: 'My year', linkLabel: 'Write a note', prompts: [{ prompt: 'When', options: ['Winter', 'Summer'] }, { prompt: 'Where', options: ['Hills', ''] }] } } } },
    })
    const game = translated.doors[0]?.task.game as AdventYearCardGame
    expect(game.title).toBe('My year')
    expect(game.prompts[0]).toEqual({ prompt: 'When', options: ['Winter', 'Summer'] })
    expect(game.prompts[1]).toEqual({ prompt: 'Where', options: ['Горы', 'Озёра'] })
    expect(game.link).toBe('/travel/new?mode=note')
  })
})

describe('компоненты #3554', () => {
  it('открытка: ответы по одному, открытка из ответов, шеринг и ссылка на заметку', async () => {
    const onComplete = jest.fn()
    const onOpenLink = jest.fn()
    const screen = await render(<AdventYearCardTask game={yearcard} onComplete={onComplete} onOpenLink={onOpenLink} share={share} />)
    await fireEvent.press(screen.getByTestId('advent-yearcard-option-0'))
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-yearcard-option-1'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Зимой')).toBeTruthy()
    expect(screen.getByText('Озёра')).toBeTruthy()
    expect(screen.getByTestId('game-share').props.children).toBe('Мой год|Зимой · Озёра')
    await fireEvent.press(screen.getByTestId('advent-yearcard-link'))
    expect(onOpenLink).toHaveBeenCalledWith('/travel/new?mode=note')
  })

  it('#4653 keeps partial and final postcard choices by guest/year/region with no extra completion', async () => {
    const original = Platform.OS
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    const key = adventLocalDraftKey('guest', 2026, 22, 'BY', 'yearcard')
    const otherOwner = adventLocalDraftKey('u123', 2026, 22, 'BY', 'yearcard')
    const otherRegion = adventLocalDraftKey('guest', 2026, 22, 'PL', 'yearcard')
    const onComplete = jest.fn()
    const page = (draftKey = key, alreadyCompleted = false) => <AdventYearCardTask game={yearcard}
      guest draftKey={draftKey} alreadyCompleted={alreadyCompleted} onComplete={onComplete}
      onOpenLink={jest.fn()} share={share} />
    try {
      localStorage.removeItem(key); localStorage.removeItem(otherOwner); localStorage.removeItem(otherRegion)
      const first = await render(page())
      await first.findByText('Время')
      await fireEvent.press(first.getByTestId('advent-yearcard-option-0'))
      expect(onComplete).not.toHaveBeenCalled()
      await first.unmount()
      const resumed = await render(page())
      await resumed.findByText('Место')
      await fireEvent.press(resumed.getByTestId('advent-yearcard-option-1'))
      expect(onComplete).toHaveBeenCalledTimes(1)
      const subtitle = resumed.getByTestId('game-share').props.children
      expect(subtitle).toBe('Мой год|Зимой · Озёра')
      await resumed.unmount()
      const completed = await render(page(key, true))
      expect((await completed.findByTestId('game-share')).props.children).toBe(subtitle)
      expect(onComplete).toHaveBeenCalledTimes(1)
      await completed.unmount()
      for (const alternate of [otherOwner, otherRegion]) {
        const isolated = await render(page(alternate, true))
        await isolated.findByText('Время')
        expect(isolated.queryByTestId('advent-yearcard-card')).toBeNull()
        await fireEvent.press(isolated.getByTestId('advent-yearcard-option-1'))
        await fireEvent.press(isolated.getByTestId('advent-yearcard-option-0'))
        expect(onComplete).toHaveBeenCalledTimes(1)
        await isolated.unmount()
      }
    } finally {
      localStorage.removeItem(key); localStorage.removeItem(otherOwner); localStorage.removeItem(otherRegion)
      Object.defineProperty(Platform, 'OS', { configurable: true, value: original })
    }
  })

  it('итоги года: зачёт по шерингу карточки — один раз', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventYearShareTask onComplete={onComplete} share={share} />)
    await screen.findByTestId('yir-share')
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('yir-share'))
    await act(async () => mockYearDone?.('shared'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Дверца засчитана!')).toBeTruthy()
    expect(screen.queryByText(/отправлены/)).toBeNull()
  })

  it('итоги года: пустой год засчитывает сразу и не говорит «отправлены»', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventYearShareTask onComplete={onComplete} share={share} />)
    await screen.findByTestId('yir-share')
    await act(async () => mockYearDone?.('empty'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Дверца засчитана!')).toBeTruthy()
    expect(screen.queryByText(/отправлены/)).toBeNull()
  })

  it('сотри иней: проведённый палец стирает ячейки, 60 % — карточка и зачёт; кнопка стирает всё', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventScratchTask game={scratch} seed="2026:27" onComplete={onComplete} share={share} />)
    const frame = screen.getByTestId('advent-scratch-frame')
    await fireEvent(frame, 'layout', { nativeEvent: { layout: { width: 80, height: 50 } } })
    // Под инеем предсказание скрыто от скринридера (на web — `aria-hidden`), после — доступно.
    expect(screen.queryByTestId('advent-scratch-fortune')).toBeNull()
    expect(screen.getByTestId('advent-scratch-fortune', { includeHiddenElements: true })).toBeTruthy()
    // Native (Fabric): `currentTarget` умеет `getBoundingClientRect`, `pageX` — от экрана. Точку
    // берём из `locationX/Y`, иначе `window.scrollX` (на native его нет) давал NaN и иней не стирался.
    const nativeTouch = (x: number, y: number) => ({
      currentTarget: { getBoundingClientRect: () => ({ left: 200, top: 300 }) },
      nativeEvent: { locationX: x, locationY: y, pageX: 200 + x, pageY: 300 + y },
    })
    await fireEvent(frame, 'responderGrant', nativeTouch(5, 5))
    expect(screen.queryByTestId('advent-scratch-cell-0')).toBeNull()
    expect(screen.getByTestId('advent-scratch-cell-2')).toBeTruthy()
    expect(onComplete).not.toHaveBeenCalled()
    // Два движения между рендерами: второе не теряет ячейки первого.
    await act(async () => {
      const { onResponderMove } = screen.getByTestId('advent-scratch-frame').props
      onResponderMove(nativeTouch(75, 5))
      onResponderMove(nativeTouch(75, 45))
    })
    expect(screen.queryByTestId(`advent-scratch-cell-${ADVENT_SCRATCH_COLUMNS - 1}`)).toBeNull()
    expect(screen.queryByTestId(`advent-scratch-cell-${ADVENT_SCRATCH_COLUMNS * ADVENT_SCRATCH_ROWS - 1}`)).toBeNull()
    for (let y = 5; y < 50; y += 10) {
      for (let x = 5; x < 80; x += 10) await fireEvent(frame, 'responderMove', nativeTouch(x, y))
    }
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('advent-scratch-celebration')).toBeTruthy()
    expect(screen.getByTestId('advent-scratch-fortune')).toBeTruthy()
    expect(screen.getByTestId('game-share')).toBeTruthy()

    const other = jest.fn()
    const second = await render(<AdventScratchTask game={scratch} seed="2026:27" onComplete={other} share={share} guest />)
    await fireEvent.press(second.getByTestId('advent-scratch-all'))
    expect(other).toHaveBeenCalledTimes(1)
    expect(second.queryByText(/засчитана/)).toBeNull()
  })
})
