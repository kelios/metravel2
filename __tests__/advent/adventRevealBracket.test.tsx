import { fireEvent, render } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { adventLocalDraftKey } from '@/components/advent/tasks/useAdventLocalDraft'

import AdventBracketTask from '@/components/advent/tasks/AdventBracketTask'
import AdventRevealTask from '@/components/advent/tasks/AdventRevealTask'
import { applyAdventOverlay } from '@/services/advent/applyOverlay'
import type { AdventBracketGame, AdventCampaignConfig, AdventRevealGame } from '@/types/advent'
import {
  adventTaskCreditsOnOpen,
  adventTaskGame,
} from '@/utils/advent/adventGames'
import { REVEAL_ORDER as ADVENT_REVEAL_ORDER, gameBracketChampion as adventBracketChampion, gameBracketPair as adventBracketPair, gameBracketPick as adventBracketPick, gameBracketStart as adventBracketStart, gameRevealPenalty as adventRevealPenalty, gameRevealStars as adventRevealStars } from '@/components/gameKit/rules'

// Новые игры дверец 3 и 7 (#3551): «Фото по кусочкам» и «Битва».

jest.mock('@/hooks/useReduceMotion', () => ({
  ...jest.requireActual('@/hooks/useReduceMotion'),
  useReduceMotion: () => true,
}))

const reveal: AdventRevealGame = {
  kind: 'reveal',
  image: 'https://metravel.by/gallery/1/photo.jpg',
  alt: 'Дворец с башней',
  options: ['Мир', 'Несвиж', 'Лида', 'Гродно'],
  answer: 1,
  fact: 'Факт',
}

const bracket: AdventBracketGame = {
  kind: 'bracket',
  entries: [
    { label: 'A', note: 'a', link: '/travels/a' },
    { label: 'B' },
    { label: 'C' },
    { label: 'D' },
  ],
}

describe('логика «Фото по кусочкам»', () => {
  it('штраф растапливает следующую закрытую плитку по порядку, полный набор не меняет', () => {
    const start = new Set([ADVENT_REVEAL_ORDER[0]])
    const once = adventRevealPenalty(start)
    expect([...once].sort()).toEqual([0, 4])
    const all = new Set(ADVENT_REVEAL_ORDER)
    expect(adventRevealPenalty(all)).toBe(all)
  })

  it('снежинки: до трёх плиток — 3, до шести — 2, дальше — 1', () => {
    expect(adventRevealStars(1)).toBe(3)
    expect(adventRevealStars(3)).toBe(3)
    expect(adventRevealStars(4)).toBe(2)
    expect(adventRevealStars(6)).toBe(2)
    expect(adventRevealStars(9)).toBe(1)
  })

  it('битая фото-игра ведёт задание по type, исправная — игра и не засчитывается открытием', () => {
    expect(adventTaskGame({ type: 'riddle', text: 't', game: { ...reveal, answer: 7 } })).toBeNull()
    expect(adventTaskGame({ type: 'riddle', text: 't', game: { ...reveal, options: ['один'] } })).toBeNull()
    expect(adventTaskGame({ type: 'open', text: 't', game: reveal })).toBe(reveal)
    expect(adventTaskCreditsOnOpen({ type: 'open', text: 't', game: reveal })).toBe(false)
  })
})

describe('логика «Битвы»', () => {
  it('8 участников: четвертьфинал → полуфинал → финал → победитель', () => {
    let state = adventBracketStart(8)
    const picks = [1, 2, 5, 6, 2, 5, 5]
    for (const winner of picks) state = adventBracketPick(state, winner)
    expect(adventBracketChampion(state)).toBe(5)
    expect(adventBracketPair(state)).toBeNull()
  })

  it('выбор не из текущей пары не меняет состояние', () => {
    const state = adventBracketStart(4)
    expect(adventBracketPick(state, 3)).toBe(state)
    expect(adventBracketPair(state)).toEqual([0, 1])
  })

  it('битва из 6 участников не рисуется — задание идёт по type', () => {
    const six: AdventBracketGame = { kind: 'bracket', entries: ['a', 'b', 'c', 'd', 'e', 'f'].map((label) => ({ label })) }
    expect(adventTaskGame({ type: 'route', text: 't', game: six })).toBeNull()
    expect(adventTaskGame({ type: 'route', text: 't', game: bracket })).toBe(bracket)
  })
})

describe('перевод новых игр', () => {
  const config: AdventCampaignConfig = {
    year: 2026,
    start: '2026-12-01',
    end: '2026-12-02',
    doors: [
      { day: 1, date: '2026-12-01', kind: 'riddle', gift: { title: 'g', text: 'g' }, task: { type: 'open', text: 't', game: reveal }, reward: { xp: 10 } },
      { day: 2, date: '2026-12-02', kind: 'planning', gift: { title: 'g', text: 'g' }, task: { type: 'route', text: 't', game: bracket }, reward: { xp: 10 } },
    ],
  }

  it('варианты фото — целиком или никак, ответ и ссылки остаются из RU', () => {
    const translated = applyAdventOverlay(config, {
      locale: 'en',
      year: 2026,
      doors: {
        '1': { task: { game: { options: ['Mir', 'Nesvizh', 'Lida', 'Grodno'], alt: 'Palace' } } },
        '2': { task: { game: { entries: [{ label: 'AA', note: 'aa' }, { label: 'BB' }] } } },
      },
    })
    const photo = translated.doors[0]?.task.game as AdventRevealGame
    expect(photo.options[1]).toBe('Nesvizh')
    expect(photo.answer).toBe(1)
    expect(photo.alt).toBe('Palace')
    expect(photo.fact).toBe('Факт')
    const battle = translated.doors[1]?.task.game as AdventBracketGame
    expect(battle.entries.map((entry) => entry.label)).toEqual(['AA', 'BB', 'C', 'D'])
    expect(battle.entries[0]?.link).toBe('/travels/a')

    const partial = applyAdventOverlay(config, { locale: 'en', year: 2026, doors: { '1': { task: { game: { options: ['Mir', '', 'Lida', 'Grodno'] } } } } })
    expect((partial.doors[0]?.task.game as AdventRevealGame).options).toEqual(reveal.options)
  })
})

describe('компоненты новых игр', () => {
  it('фото: плитка тает по нажатию, промах растапливает ещё одну, разгадка — зачёт и снежинки', async () => {
    const onComplete = jest.fn()
    const screen = await render(<AdventRevealTask game={reveal} onComplete={onComplete} />)
    expect(screen.queryByTestId('advent-reveal-tile-4')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-reveal-tile-2'))
    expect(screen.queryByTestId('advent-reveal-tile-2')).toBeNull()
    await fireEvent.press(screen.getByTestId('advent-reveal-option-0'))
    expect(screen.getByTestId('advent-reveal-miss')).toBeTruthy()
    expect(screen.queryByTestId('advent-reveal-tile-0')).toBeNull()
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-reveal-option-1'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Снежинок: 3 из 3')).toBeTruthy()
    expect(screen.getByTestId('advent-reveal-fact')).toBeTruthy()
    expect(screen.getByTestId('advent-reveal-celebration')).toBeTruthy()
  })

  it('битва: два круга до победителя, ссылка победителя и повторная игра без второго зачёта', async () => {
    const onComplete = jest.fn()
    const onOpenLink = jest.fn()
    const screen = await render(<AdventBracketTask game={bracket} onComplete={onComplete} onOpenLink={onOpenLink} />)
    expect(screen.getByText('Полуфинал: пара 1 из 2')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('advent-bracket-entry-0'))
    await fireEvent.press(screen.getByTestId('advent-bracket-entry-3'))
    expect(screen.getByText('Финал')).toBeTruthy()
    expect(onComplete).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByTestId('advent-bracket-entry-0'))
    expect(onComplete).toHaveBeenCalledTimes(1)
    await fireEvent.press(screen.getByTestId('advent-bracket-link'))
    expect(onOpenLink).toHaveBeenCalledWith('/travels/a')
    await fireEvent.press(screen.getByTestId('advent-bracket-again'))
    for (const index of [1, 2, 1]) await fireEvent.press(screen.getByTestId(`advent-bracket-entry-${index}`))
    expect(screen.getByTestId('advent-bracket-result')).toBeTruthy()
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  // Гостю зачёта нет (#3519): праздник без «дверца засчитана».
  it('гость: итог фото и битвы без «засчитана»', async () => {
    const photo = await render(<AdventRevealTask game={reveal} guest onComplete={jest.fn()} />)
    await fireEvent.press(photo.getByTestId('advent-reveal-option-1'))
    expect(photo.getByText('Угадали!')).toBeTruthy()
    expect(photo.queryByText(/засчитана/)).toBeNull()

    const battle = await render(<AdventBracketTask game={bracket} guest onComplete={jest.fn()} onOpenLink={jest.fn()} />)
    for (const index of [0, 2, 0]) await fireEvent.press(battle.getByTestId(`advent-bracket-entry-${index}`))
    expect(battle.getByText('Выбор сделан!')).toBeTruthy()
    expect(battle.queryByText(/засчитана/)).toBeNull()
  })
})

it('#4658 resumes revealed tiles and penalty after closing, or explicitly resets', async () => {
  const prior = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  const key = adventLocalDraftKey('guest', 2026, 3, 'BY', 'reveal')
  const onComplete = jest.fn()
  const page = () => <AdventRevealTask game={reveal} onComplete={onComplete} draftKey={key} />
  try {
    localStorage.removeItem(key)
    const initial = await render(page())
    await initial.findByTestId('advent-reveal-counter')
    await fireEvent.press(initial.getByTestId('advent-reveal-tile-0'))
    await fireEvent.press(initial.getByTestId('advent-reveal-option-0'))
    await initial.unmount()
    const resumed = await render(page())
    await fireEvent.press(await resumed.findByTestId('advent-draft-resume'))
    expect(resumed.queryByTestId('advent-reveal-tile-0')).toBeNull()
    expect(resumed.getByTestId('advent-reveal-option-0').props.accessibilityState.disabled).toBe(true)
    expect(onComplete).not.toHaveBeenCalled()
    await resumed.unmount()
    const reset = await render(page())
    await fireEvent.press(await reset.findByTestId('advent-draft-reset'))
    expect(reset.getByTestId('advent-reveal-tile-0')).toBeTruthy()
    expect(reset.getByTestId('advent-reveal-option-0').props.accessibilityState.disabled).toBe(false)
    await fireEvent.press(reset.getByTestId('advent-reveal-option-1'))
    expect(onComplete).toHaveBeenCalledTimes(1)
  } finally { localStorage.removeItem(key); Object.defineProperty(Platform, 'OS', { configurable: true, value: prior }) }
})
