import path from 'node:path'
import { fireEvent, render } from '@testing-library/react-native'

import campaign from '@/data/advent/2026.json'

import AdventStoryTask from '@/components/advent/tasks/AdventStoryTask'
import AdventThisOrThatTask from '@/components/advent/tasks/AdventThisOrThatTask'
import AdventTrueFalseTask from '@/components/advent/tasks/AdventTrueFalseTask'
import { applyAdventOverlay } from '@/services/advent/applyOverlay'
import type { AdventCampaignConfig, AdventStoryGame, AdventThisOrThatGame, AdventTrueFalseGame } from '@/types/advent'
import { adventTaskCreditsOnOpen, adventTaskGame } from '@/utils/advent/adventGames'
import { gameStoryIsEnding as adventStoryIsEnding, gameStoryScene as adventStoryScene } from '@/components/gameKit/rules'

// Игры дверец 10–12 (#3552): история с выбором, «Правда или выдумка», «Или — или».

// CommonJS-валидатор общий с гейтом `scripts/validate-advent-config.mjs`.
const { validateAdventConfig, defaultRouteExists } = require('../../scripts/lib/advent-config-validator.js') as {
  validateAdventConfig: (config: unknown, options?: { routeExists?: (route: string) => boolean }) => string[]
  defaultRouteExists: (root: string) => (route: string) => boolean
}
const routeExists = defaultRouteExists(path.resolve(__dirname, '..', '..'))

type RawGame = Record<string, unknown> & { scenes?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> }
/** Копия боевого конфига с правкой игры дверцы `day`. */
const withGame = (day: number, edit: (game: RawGame) => void): unknown => {
  const copy = JSON.parse(JSON.stringify(campaign)) as { doors: Array<{ day: number; task: { game: RawGame } }> }
  edit(copy.doors.find((door) => door.day === day)!.task.game)
  return copy
}

jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => true,
}))

const story: AdventStoryGame = {
  kind: 'story',
  start: 'a',
  scenes: [
    { id: 'a', text: 'Начало', choices: [{ label: 'Налево', to: 'b' }, { label: 'Направо', to: 'end2' }] },
    { id: 'b', text: 'Развилка', choices: [{ label: 'Дальше', to: 'end1' }, { label: 'Назад к концу', to: 'end2' }] },
    { id: 'end1', text: 'Финал один', ending: 'Первая' },
    { id: 'end2', text: 'Финал два', ending: 'Вторая' },
  ],
}

const truefalse: AdventTrueFalseGame = {
  kind: 'truefalse',
  items: [
    { statement: 'Правдивое', isTrue: true, explain: 'Так и есть' },
    { statement: 'Выдуманное', isTrue: false, explain: 'Не так' },
  ],
}

const thisorthat: AdventThisOrThatGame = {
  kind: 'thisorthat',
  rounds: [
    { left: 'Каток', right: 'Лес' },
    { left: 'Кафе', right: 'Вершина' },
    { left: 'Дом', right: 'Кошки' },
  ],
  tiers: [
    { min: 0, title: 'Горожанин', text: 't0' },
    { min: 2, title: 'Ходок', text: 't2', link: '/travels/x', linkLabel: 'Маршрут' },
  ],
}

describe('логика новых игр', () => {
  it('сцена истории по id, концовка — сцена без выборов; битая история идёт по type', () => {
    expect(adventStoryScene(story, 'b')?.text).toBe('Развилка')
    expect(adventStoryScene(story, 'нет')).toBeNull()
    expect(adventStoryIsEnding(story.scenes[2]!)).toBe(true)
    expect(adventStoryIsEnding(story.scenes[0]!)).toBe(false)
    expect(adventTaskGame({ type: 'open', text: 't', game: { ...story, start: 'нет' } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: story })).toBe(story)
    expect(adventTaskCreditsOnOpen({ type: 'open', text: 't', game: truefalse })).toBe(false)
    expect(adventTaskGame({ type: 'open', text: 't', game: { ...thisorthat, rounds: [] } })).toBeNull()
  })

  it('перевод: сцены, утверждения и раунды по индексу, ответы и переходы — из RU', () => {
    const config: AdventCampaignConfig = {
      year: 2026,
      start: '2026-12-01',
      end: '2026-12-03',
      doors: [
        { day: 1, date: '2026-12-01', kind: 'content', gift: { title: 'g', text: 'g' }, task: { type: 'open', text: 't', game: story }, reward: { xp: 10 } },
        { day: 2, date: '2026-12-02', kind: 'riddle', gift: { title: 'g', text: 'g' }, task: { type: 'open', text: 't', game: truefalse }, reward: { xp: 10 } },
        { day: 3, date: '2026-12-03', kind: 'content', gift: { title: 'g', text: 'g' }, task: { type: 'open', text: 't', game: thisorthat }, reward: { xp: 10 } },
      ],
    }
    const translated = applyAdventOverlay(config, {
      locale: 'en',
      year: 2026,
      doors: {
        '1': { task: { game: { scenes: [{ text: 'Start', choices: [{ label: 'Left' }, { label: 'Right' }] }, {}, { text: 'End one', ending: 'First' }] } } },
        '2': { task: { game: { statements: [{ statement: 'True one', explain: 'Indeed' }] } } },
        '3': { task: { game: { rounds: [{ left: 'Rink', right: 'Forest' }], tiers: [{ title: 'Townie' }] } } },
      },
    })
    const s = translated.doors[0]?.task.game as AdventStoryGame
    expect(s.scenes[0]?.choices?.map((c) => [c.label, c.to])).toEqual([['Left', 'b'], ['Right', 'end2']])
    expect(s.scenes[1]?.text).toBe('Развилка')
    expect(s.scenes[2]?.ending).toBe('First')
    const tf = translated.doors[1]?.task.game as AdventTrueFalseGame
    expect(tf.items[0]).toEqual({ statement: 'True one', isTrue: true, explain: 'Indeed' })
    expect(tf.items[1]?.statement).toBe('Выдуманное')
    const tt = translated.doors[2]?.task.game as AdventThisOrThatGame
    expect(tt.rounds[0]).toEqual({ left: 'Rink', right: 'Forest' })
    expect(tt.tiers[0]?.title).toBe('Townie')
    expect(tt.tiers[1]?.link).toBe('/travels/x')
  })
})

describe('валидатор новых игр', () => {
  it('история: цикл, недостижимая сцена, одна концовка и битый переход — ошибки', () => {
    const cycle = validateAdventConfig(withGame(10, (game) => { game.scenes![2]!.choices = [{ label: 'x', to: 'station' }, { label: 'y', to: 'endingTable' }] }), { routeExists })
    expect(cycle.some((message) => message.includes('цикл'))).toBe(true)
    const orphan = validateAdventConfig(withGame(10, (game) => { game.scenes!.push({ id: 'lost', text: 't', ending: 'e' }) }), { routeExists })
    expect(orphan.some((message) => message.includes('lost недостижима'))).toBe(true)
    const oneEnding = validateAdventConfig(
      withGame(10, (game) => {
        game.scenes = [
          { id: 'station', text: 't', choices: [{ label: 'a', to: 'end' }, { label: 'b', to: 'end' }] },
          { id: 'end', text: 't', ending: 'e' },
        ]
      }),
      { routeExists },
    )
    expect(oneEnding.some((message) => message.includes('минимум две концовки'))).toBe(true)
    const dangling = validateAdventConfig(withGame(10, (game) => { (game.scenes![0]!.choices as Array<{ to: string }>)[0]!.to = 'nowhere' }), { routeExists })
    expect(dangling.some((message) => message.includes('несуществующую сцену'))).toBe(true)
  })

  it('правда или выдумка: без выдуманных карточек и без isTrue — ошибки', () => {
    const allTrue = validateAdventConfig(withGame(11, (game) => game.items!.forEach((item) => { item.isTrue = true })), { routeExists })
    expect(allTrue.some((message) => message.includes('и правда, и выдумка'))).toBe(true)
    const noFlag = validateAdventConfig(withGame(11, (game) => { delete game.items![0]!.isTrue }), { routeExists })
    expect(noFlag.some((message) => message.includes('isTrue'))).toBe(true)
  })

  it('или — или: порог звания выше числа раундов — ошибка', () => {
    const errors = validateAdventConfig(withGame(12, (game) => { (game.tiers as Array<{ min: number }>)[3]!.min = 6 }), { routeExists })
    expect(errors.some((message) => message.includes('min — целое от 0 до 5'))).toBe(true)
  })
})

describe('компоненты новых игр', () => {
  it('история: развилки до концовки — один зачёт, перечитывание без второго', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventStoryTask game={story} onComplete={onComplete} />)
    await fireEvent.press(screen.getByTestId('advent-story-choice-0'))
    expect(screen.getByTestId('advent-story-scene-b')).toBeTruthy()
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-story-choice-0'))
    expect(screen.getByText('Первая')).toBeTruthy()
    expect(onComplete).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId('advent-story-again'))
    await fireEvent.press(screen.getByTestId('advent-story-choice-1'))
    expect(screen.getByText('Вторая')).toBeTruthy()
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('restores the latest valid ending for its browser owner without another credit', async () => {
    const values = new Map<string, string>([['other-owner', 'b']])
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key),
        setItem: (key: string, value: string) => values.set(key, value),
      },
    })
    try {
      const onComplete = jest.fn()
      const first = await render(<AdventStoryTask game={story} endingKey="guest" onComplete={onComplete} />)
      await fireEvent.press(first.getByTestId('advent-story-choice-1'))
      expect(values.get('guest')).toBe('end2')
      expect(onComplete).toHaveBeenCalledTimes(1)
      await first.unmount()

      const returned = await render(<AdventStoryTask game={story} endingKey="guest" alreadyCompleted onComplete={onComplete} />)
      expect(returned.getByText('Вторая')).toBeTruthy()
      expect(returned.queryByTestId('advent-story-celebration')).toBeNull()
      await fireEvent.press(returned.getByTestId('advent-story-again'))
      await fireEvent.press(returned.getByTestId('advent-story-choice-0'))
      await fireEvent.press(returned.getByTestId('advent-story-choice-0'))
      expect(returned.getByText('Первая')).toBeTruthy()
      expect(values.get('guest')).toBe('end1')
      expect(onComplete).toHaveBeenCalledTimes(1)
      await returned.unmount()

      const legacy = await render(<AdventStoryTask game={story} endingKey="other-owner" alreadyCompleted onComplete={onComplete} />)
      expect(legacy.getByTestId('advent-story-scene-a')).toBeTruthy()
      await fireEvent.press(legacy.getByTestId('advent-story-choice-1'))
      expect(legacy.getByText('Вторая')).toBeTruthy()
      expect(onComplete).toHaveBeenCalledTimes(1)
    } finally {
      if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })

  it('правда или выдумка: вердикт с пояснением, счёт и зачёт после последней карточки', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventTrueFalseTask game={truefalse} onComplete={onComplete} />)
    await fireEvent.press(screen.getByTestId('advent-truefalse-true'))
    expect(screen.getByText('Верно!')).toBeTruthy()
    expect(screen.getByText('Так и есть')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-truefalse-next'))
    await fireEvent.press(screen.getByTestId('advent-truefalse-true'))
    expect(screen.getByText('А это выдумка')).toBeTruthy()
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-truefalse-next'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Угадано: 1 из 2')).toBeTruthy()
  })

  it('или — или: звание по числу правых выборов, ссылка звания и зачёт при любом итоге', async () => {
    const onComplete = jest.fn()
    const onOpenLink = jest.fn()
    const screen = await render(<AdventThisOrThatTask game={thisorthat} onComplete={onComplete} onOpenLink={onOpenLink} />)
    expect(screen.getByText('Выбор 1 из 3')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-thisorthat-right'))
    await fireEvent.press(screen.getByTestId('advent-thisorthat-left'))
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-thisorthat-right'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Ходок')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-thisorthat-link'))
    expect(onOpenLink).toHaveBeenCalledWith('/travels/x')
  })

  // Гостю зачёта нет (#3519): итог без «дверца засчитана».
  it('гость: итог истории, карточек и «Или — или» без «засчитана»', async () => {
    const tale = await render(<AdventStoryTask game={story} guest onComplete={jest.fn()} />)
    await fireEvent.press(tale.getByTestId('advent-story-choice-1'))
    expect(tale.getByText('История дочитана!')).toBeTruthy()
    expect(tale.queryByText(/засчитана/)).toBeNull()

    const cards = await render(<AdventTrueFalseTask game={truefalse} guest onComplete={jest.fn()} />)
    for (let card = 0; card < truefalse.items.length; card += 1) {
      await fireEvent.press(cards.getByTestId('advent-truefalse-false'))
      await fireEvent.press(cards.getByTestId('advent-truefalse-next'))
    }
    expect(cards.getByText('Все карточки пройдены!')).toBeTruthy()
    expect(cards.queryByText(/засчитана/)).toBeNull()

    const pairs = await render(<AdventThisOrThatTask game={thisorthat} guest onComplete={jest.fn()} onOpenLink={jest.fn()} />)
    for (let round = 0; round < thisorthat.rounds.length; round += 1) await fireEvent.press(pairs.getByTestId('advent-thisorthat-left'))
    expect(pairs.getByText('Горожанин')).toBeTruthy()
    expect(pairs.queryByText(/засчитана/)).toBeNull()
  })
})
