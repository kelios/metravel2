import { fireEvent, render } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'

import AdventHouseFacade from '@/components/advent/AdventHouseFacade'
import { ADVENT_HOUSE_ASPECT_RATIO, ADVENT_HOUSE_WINDOWS, ADVENT_WINDOW_GLASS } from '@/components/advent/adventHouseLayout'
import { ADVENT_FROST_OPACITY, ADVENT_VISUAL_ASSETS } from '@/constants/adventVisuals'
import { getAdventCampaign } from '@/services/advent/loadCampaign'
import { ADVENT_MILESTONES, windowLook } from '@/components/advent/adventDoorVisuals'
import { translate } from '@/i18n'
import type { AdventDoorView } from '@/hooks/useAdventCampaign'
import { i18n } from '@/i18n'

jest.mock('@/components/ui/ImageCardMedia', () => {
  const React = require('react')
  const { View } = require('react-native')
  return (props: Record<string, unknown>) => React.createElement(View, props)
})

const createDoors = (): AdventDoorView[] => getAdventCampaign().doors.map((door) => ({ ...door, state: 'locked' }))

describe('approved advent house facade', () => {
  beforeEach(async () => { await i18n.changeLanguage('ru') })

  it('maps only 24 real main doors to invariant artwork coordinates, with numbers and no scene captions', async () => {
    const doors = createDoors()
    const screen = await render(<AdventHouseFacade doors={doors} onPressDoor={jest.fn()} />)
    expect(screen.getAllByRole('button')).toHaveLength(24)
    expect(screen.getAllByText(/^\d+$/, { includeHiddenElements: true })).toHaveLength(24)
    expect(screen.queryByTestId('advent-door-25')).toBeNull()
    expect(screen.queryByText(doors[0].gift.title)).toBeNull()
    expect(screen.queryByText('Открыть')).toBeNull()

    for (const { day, style } of ADVENT_HOUSE_WINDOWS) {
      const button = screen.getByTestId(`advent-door-${day}`)
      expect(StyleSheet.flatten(button.props.style)).toMatchObject(style)
      expect(button.props.title).toBeUndefined()
      expect(button.props['data-tooltip']).toBeUndefined()
      expect(button.props.dataSet?.tooltip).toBeUndefined()
    }
    const facade = screen.getByTestId('advent-house-facade')
    expect(StyleSheet.flatten(facade.props.style)).toMatchObject({ aspectRatio: 2 / 3, width: '100%', maxWidth: 900 })
    expect(facade.props.onLayout).toBeUndefined()
    expect(screen.getByTestId('advent-house-artwork', { includeHiddenElements: true }).props.source).toBe(ADVENT_VISUAL_ASSETS.facade)
    expect(screen.getByTestId('advent-door-1').props.accessibilityLabel).toMatch(/Дверца 1, 1 декабря, Откроется/)
  })

  it('keeps frost on available and locked doors, clears opened/done rooms and accents today', async () => {
    const doors = createDoors()
    doors[0].state = 'available'
    doors[2].state = 'opened'
    doors[3].state = 'done'
    const screen = await render(<AdventHouseFacade doors={doors} todayDay={3} onPressDoor={jest.fn()} />)
    for (const day of [1, 2]) {
      expect(screen.getByTestId(`advent-window-dim-${day}`, { includeHiddenElements: true })).toBeTruthy()
      expect(StyleSheet.flatten(screen.getByTestId(`advent-window-frost-${day}`, { includeHiddenElements: true }).props.style).opacity).toBe(ADVENT_FROST_OPACITY)
      expect(screen.getByTestId(`advent-window-frost-${day}`, { includeHiddenElements: true }).props.placeholderColor).toBe('#00000000')
      expect(screen.queryByTestId(`advent-window-clear-${day}`, { includeHiddenElements: true })).toBeNull()
    }
    for (const day of [3, 4]) {
      expect(screen.getByTestId(`advent-window-clear-${day}`, { includeHiddenElements: true })).toBeTruthy()
      expect(screen.queryByTestId(`advent-window-frost-${day}`, { includeHiddenElements: true })).toBeNull()
      expect(screen.queryByTestId(`advent-window-dim-${day}`, { includeHiddenElements: true })).toBeNull()
    }
    expect(screen.getByTestId('advent-window-today-3', { includeHiddenElements: true })).toBeTruthy()
    expect(screen.getByTestId('advent-door-4').props.accessibilityLabel).toMatch(/Выполнена/)
  })

  it('forwards the original available door and disables future and identity/hydration-unready windows', async () => {
    const doors = createDoors()
    doors[0].state = 'available'
    const onPress = jest.fn()
    const screen = await render(<AdventHouseFacade doors={doors} onPressDoor={onPress} />)
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(onPress).toHaveBeenLastCalledWith(doors[0])
    await fireEvent.press(screen.getByTestId('advent-door-2'))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('advent-door-2').props.accessibilityState.disabled).toBe(true)
    await screen.rerender(<AdventHouseFacade doors={doors} disabled onPressDoor={onPress} />)
    await fireEvent.press(screen.getByTestId('advent-door-1'))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('advent-door-1').props.accessibilityState.disabled).toBe(true)
  })
})

// #3516: пропущенное окно открывается сейчас, будущее — нет; выполненное отличается от открытого.
describe('window looks on the house (#3516)', () => {
  beforeEach(async () => { await i18n.changeLanguage('ru') })

  it('derives the look from state and the campaign day', () => {
    expect(windowLook({ date: '2026-12-02', state: 'available' }, '2026-12-05')).toBe('missed')
    expect(windowLook({ date: '2026-12-05', state: 'available' }, '2026-12-05')).toBe('ready')
    expect(windowLook({ date: '2026-12-02', state: 'available' }, null)).toBe('ready')
    expect(windowLook({ date: '2026-12-06', state: 'locked' }, '2026-12-05')).toBe('future')
    expect(windowLook({ date: '2026-12-01', state: 'opened' }, '2026-12-05')).toBe('opened')
    expect(windowLook({ date: '2026-12-01', state: 'done' }, '2026-12-05')).toBe('done')
  })

  // Числа вех вшиты в фразу для диктора на 5 языках: смена константы без перевода — ошибка.
  it.each(['ru', 'be', 'uk', 'pl', 'en'])('names every milestone in the %s spoken label', async (locale) => {
    await i18n.changeLanguage(locale)
    const phrase = translate('adventStatic:header.milestones', { value1: '0', value2: '3' })
    expect(phrase.match(/\d+/g)?.slice(0, ADVENT_MILESTONES.length).map(Number)).toEqual([...ADVENT_MILESTONES])
  })

  it('gives every look its own marker and spoken label', async () => {
    const doors = createDoors()
    doors[0].state = 'done'
    doors[1].state = 'available'
    doors[2].state = 'opened'
    doors[3].state = 'available'
    doors[4].state = 'available'
    const hidden = { includeHiddenElements: true }
    const screen = await render(<AdventHouseFacade doors={doors} todayDay={5} todayIso={doors[4].date} onPressDoor={jest.fn()} />)
    expect(screen.getByTestId('advent-window-done-1', hidden)).toBeTruthy()
    for (const day of [2, 4]) expect(screen.getByTestId(`advent-window-missed-${day}`, hidden)).toBeTruthy()
    for (const day of [3, 5]) {
      expect(screen.queryByTestId(`advent-window-missed-${day}`, hidden)).toBeNull()
      expect(screen.queryByTestId(`advent-window-done-${day}`, hidden)).toBeNull()
    }
    for (let day = 1; day <= 5; day += 1) expect(screen.queryByTestId(`advent-window-future-${day}`, hidden)).toBeNull()
    for (let day = 6; day <= 24; day += 1) expect(screen.getByTestId(`advent-window-future-${day}`, hidden)).toBeTruthy()
    expect(screen.getByTestId('advent-door-2').props.accessibilityLabel).toBe('Дверца 2, 2 декабря, пропущена, можно открыть')
    expect(screen.getByTestId('advent-door-5').props.accessibilityLabel).toBe('Дверца 5, 5 декабря, Открыть')
    expect(screen.getByTestId('advent-door-1').props.accessibilityLabel).toMatch(/Выполнена$/)
    expect(screen.getByTestId('advent-door-6').props.accessibilityLabel).toMatch(/Откроется$/)

    // Без даты дня (статический кадр, админ-превью) пропуски не выводятся.
    await screen.rerender(<AdventHouseFacade doors={doors} todayDay={5} onPressDoor={jest.fn()} />)
    expect(screen.queryByTestId('advent-window-missed-2', hidden)).toBeNull()
  })
})

describe('facade geometry at phone and desktop sizes', () => {
  it.each([288, 358, 680, 900])('keeps 44px targets separated at house width %d', (width) => {
    const height = width / ADVENT_HOUSE_ASPECT_RATIO
    const boxes = ADVENT_HOUSE_WINDOWS.map(({ style }) => ({
      left: parseFloat(String(style.left)) / 100 * width,
      top: parseFloat(String(style.top)) / 100 * height,
      width: Math.max(44, parseFloat(String(style.width)) / 100 * width),
      height: Math.max(44, parseFloat(String(style.height)) / 100 * height),
    }))
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i]
      expect(a.width).toBeGreaterThanOrEqual(44)
      expect(a.height).toBeGreaterThanOrEqual(44)
      expect(a.left).toBeGreaterThanOrEqual(0)
      expect(a.left + a.width).toBeLessThanOrEqual(width)
      for (const b of boxes.slice(i + 1)) {
        expect(a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top).toBe(true)
      }
    }
    expect(parseFloat(String(ADVENT_WINDOW_GLASS.width)) * 0.2).toBeCloseTo(17.1)
    expect(parseFloat(String(ADVENT_WINDOW_GLASS.height)) * 0.1 / ADVENT_HOUSE_ASPECT_RATIO).toBeCloseTo(12.3)
  })
})
