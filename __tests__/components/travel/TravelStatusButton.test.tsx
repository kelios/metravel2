import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { PanResponder, Platform, type PanResponderCallbacks, type PanResponderGestureState } from 'react-native'

// --- mocks ---

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(),
}))

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: jest.fn(),
}))

jest.mock('@/stores/travelStatusStore', () => ({
  // #994: travelStatus на React Query — реактивный список + модульные функции.
  useTravelStatus: jest.fn(() => []),
  setTravelStatus: jest.fn(() => Promise.resolve()),
  removeTravelStatus: jest.fn(() => Promise.resolve()),
  parseTravelStatusDateParts: jest.fn((value: unknown) => {
    if (typeof value !== 'string') return null
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    if (!match) return null
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    return date.getFullYear() === Number(match[1]) &&
      date.getMonth() === Number(match[2]) - 1 &&
      date.getDate() === Number(match[3])
      ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
      : null
  }),
}))

jest.mock('@/utils/toast', () => ({
  showToast: jest.fn(() => Promise.resolve()),
}))

jest.mock('@/components/calendar/MiniCalendar', () => {
  return function MockMiniCalendar({ onDayPress, selectedDate }: any) {
    const { Pressable, Text, View } = require('react-native')
    return (
      <View testID="planned-date-calendar">
        <Text>Календарь выбора даты</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="15 Июль"
          onPress={() => onDayPress?.('2026-07-15')}
        >
          <Text>15</Text>
        </Pressable>
        {selectedDate ? <Text>{selectedDate}</Text> : null}
      </View>
    )
  }
})

jest.mock('@/styles/globalFocus', () => ({
  globalFocusStyles: { focusable: {} },
}))

const { useAuth } = require('@/context/AuthContext') as { useAuth: jest.Mock }
const { useRequireAuth } = require('@/hooks/useRequireAuth') as { useRequireAuth: jest.Mock }
const { useTravelStatus, setTravelStatus, removeTravelStatus } = require('@/stores/travelStatusStore') as {
  useTravelStatus: jest.Mock
  setTravelStatus: jest.Mock
  removeTravelStatus: jest.Mock
}
const { showToast } = require('@/utils/toast') as { showToast: jest.Mock }

import TravelStatusButton, { SM_CHIP_HEIGHT, SM_TOUCH_TARGET_HEIGHT } from '@/components/travel/TravelStatusButton'

const baseProps = {
  travelId: 42,
  travelTitle: 'Alps Trek',
  travelUrl: '/travels/alps-trek',
  travelImageUrl: 'https://example.com/img.jpg',
  travelCountry: 'Switzerland',
}

// Текущий статус id=42 — компонент находит его в списке useTravelStatus().
const currentEntry = (overrides: Record<string, any>) => ({
  id: 42,
  type: 'travel',
  title: 'Alps Trek',
  url: '/travels/alps-trek',
  addedAt: 100,
  ...overrides,
})

const makeAuthMock = (isAuthenticated = false, userId: string | null = null) => ({
  isAuthenticated,
  userId,
})

const makeRequireAuthMock = (requireAuth = jest.fn()) => ({
  requireAuth,
})

beforeEach(() => {
  jest.clearAllMocks()
  Platform.OS = 'ios'
  useAuth.mockReturnValue(makeAuthMock())
  useRequireAuth.mockReturnValue(makeRequireAuthMock())
  useTravelStatus.mockReturnValue([])
})

describe('TravelStatusButton — полный режим (default)', () => {
  it('отображает кнопку «Добавить в план» при отсутствии статуса', async () => {
    await render(<TravelStatusButton {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Добавить в план' })).toBeTruthy()
  })

  // #5313: в доле ряда телефона подпись с датой переносится внутри пилюли, а не выходит за край.
  it('подпись с датой плана — один сжимаемый текст', async () => {
    const { StyleSheet } = require('react-native')
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    useTravelStatus.mockReturnValue([currentEntry({ status: 'planned', plannedDate: '2026-05-12' })])
    await render(<TravelStatusButton {...baseProps} />)

    const [label] = screen.getByRole('button', { name: 'Планирую' }).children.filter(
      (node) => typeof node !== 'string' && StyleSheet.flatten(node.props.style)?.fontWeight === '600',
    )
    expect(label).toHaveTextContent(/^Планирую · 12 мая 2026/)
    expect(StyleSheet.flatten((label as any).props.style).flexShrink).toBe(1)
  })

  // Ряд действий статьи на desktop: статус — 36 px чип, как соседние офлайн,
  // навигатор и GPX; по умолчанию кнопка остаётся 44 px.
  // #3192: у чипа нажимается прозрачная рамка 44 px — `hitSlop` тач-таргет не
  // добирает, — а высоту ряда она не меняет.
  it('size="sm": видимый чип 36 px внутри нажимаемой рамки 44 px, ряд остаётся высотой чипа', async () => {
    const { StyleSheet } = require('react-native')
    const view = await render(<TravelStatusButton {...baseProps} size="sm" style={{ flexShrink: 1 }} />)
    const button = screen.getByRole('button', { name: 'Добавить в план' })
    const target = StyleSheet.flatten(button.props.style)
    const chip = StyleSheet.flatten(screen.getByTestId('travel-status-chip').props.style)

    expect(target.minHeight).toBe(SM_TOUCH_TARGET_HEIGHT)
    expect(SM_TOUCH_TARGET_HEIGHT).toBeGreaterThanOrEqual(44)
    expect(button.props.hitSlop).toBeUndefined()
    // Рамка прозрачна: фон и обводка принадлежат чипу.
    expect(target.backgroundColor).toBeUndefined()
    expect(target.borderWidth).toBeUndefined()
    expect(chip.minHeight).toBe(SM_CHIP_HEIGHT)
    expect(chip.paddingVertical).toBe(0)
    expect(chip.borderWidth).toBe(1)
    expect(chip.backgroundColor).toBeTruthy()
    // Высота в потоке = рамка минус поля = высота чипа: ряд действий не раздвигается.
    expect(target.minHeight + 2 * target.marginVertical).toBe(SM_CHIP_HEIGHT)
    // Стиль вызывающего (сжатие в ряду) остаётся на нажимаемом элементе.
    expect(target.flexShrink).toBe(1)
    await view.unmount()

    await render(<TravelStatusButton {...baseProps} />)
    const regular = StyleSheet.flatten(screen.getByRole('button', { name: 'Добавить в план' }).props.style)
    expect(regular.minHeight).toBe(44)
    expect(regular.marginVertical).toBeUndefined()
    expect(screen.queryByTestId('travel-status-chip')).toBeNull()
  })

  it('size="sm": нажатие по рамке открывает выбор статуса', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} size="sm" />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    expect(screen.getByText('Был здесь')).toBeTruthy()
  })

  it('отображает текущий статус, если он задан', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'visited' })])
    await render(<TravelStatusButton {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Был здесь' })).toBeTruthy()
  })

  it('отображает plannedDate рядом с меткой', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'planned', plannedDate: '2026-08-15' })])
    await render(<TravelStatusButton {...baseProps} />)
    expect(screen.getByText('· 15 августа 2026 г.')).toBeTruthy()
  })

  it('вызывает requireAuth и не открывает модал, если пользователь не авторизован', async () => {
    const requireAuth = jest.fn()
    useRequireAuth.mockReturnValue(makeRequireAuthMock(requireAuth))
    useAuth.mockReturnValue(makeAuthMock(false))

    await render(<TravelStatusButton {...baseProps} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))

    expect(requireAuth).toHaveBeenCalledTimes(1)
    // Модал не должен открыться (нет элементов листа опций)
    expect(screen.queryByText('Был здесь')).toBeNull()
  })

  it('открывает модал при нажатии авторизованным пользователем', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    // Заголовок в модале + текст кнопки — оба содержат «Добавить в план»
    expect(screen.getAllByText('Добавить в план').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Был здесь')).toBeTruthy()
    expect(screen.getByText('Планирую')).toBeTruthy()
    expect(screen.getByText('Хочу поехать')).toBeTruthy()
  })

  it('вызывает setStatus при выборе статуса «Был здесь»', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))

    await render(<TravelStatusButton {...baseProps} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Был здесь' }))
    })

    expect(setTravelStatus).toHaveBeenCalledWith(
      expect.objectContaining({ id: 42, status: 'visited', title: 'Alps Trek' }),
      '1'
    )
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', text1: 'Был здесь' })
    )
  })

  it('показывает календарь при выборе «Планирую»', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Планирую' }))

    expect(screen.getByText('Укажите дату поездки')).toBeTruthy()
    expect(screen.getByText('Дата поездки')).toBeTruthy()
    expect(screen.getByText('Выберите день в календаре.')).toBeTruthy()
    expect(screen.getByTestId('planned-date-calendar')).toBeTruthy()
    expect(screen.getByText('Дата не выбрана')).toBeTruthy()
  })

  it('на web показывает встроенный календарь без ручного поля ввода даты', async () => {
    Platform.OS = 'web'
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Планирую' }))

    expect(screen.getByTestId('planned-date-calendar')).toBeTruthy()
    expect(screen.queryByPlaceholderText('ГГГГ-ММ-ДД')).toBeNull()
    expect(screen.queryByLabelText('Дата поездки')).toBeNull()
  })

  it('сохраняет planned статус с датой, выбранной в календаре', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Планирую' }))
    await fireEvent.press(screen.getByRole('button', { name: '15 Июль' }))
    expect(screen.getByText('Выбрано: 15 июля 2026 г.')).toBeTruthy()

    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Сохранить дату' }))
    })

    expect(setTravelStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 42,
        status: 'planned',
        plannedDate: '2026-07-15',
      }),
      '1'
    )
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', text1: 'Добавлено в планы', text2: '15 июля 2026 г.' })
    )
  })

  it('показывает ошибку при попытке сохранить пустую дату', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Планирую' }))
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Сохранить дату' }))
    })

    expect(screen.getByText('Укажите дату')).toBeTruthy()
  })

  it('показывает кнопку «Убрать из плана», если статус уже задан', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'wishlist' })])
    useAuth.mockReturnValue(makeAuthMock(true, '1'))

    await render(<TravelStatusButton {...baseProps} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Хочу поехать' }))
    expect(screen.getByRole('button', { name: 'Убрать из плана' })).toBeTruthy()
  })

  it('вызывает removeStatus при нажатии «Убрать из плана»', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'wishlist' })])
    useAuth.mockReturnValue(makeAuthMock(true, '1'))

    await render(<TravelStatusButton {...baseProps} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Хочу поехать' }))
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Убрать из плана' }))
    })

    expect(removeTravelStatus).toHaveBeenCalledWith(42, '1')
  })
})

// #2230: лист «Добавить в план» на native — общий `BottomSheet`, без своей копии
// Modal/ручки/жеста. Собственный жест висел внутри Pressable листа и имел только
// `onMoveShouldSet*`: ответчиком на старте становился предок, шапку на движении
// уже не спрашивали — свайп вниз не доходил (Android-эмулятор, 05.10.2026).
describe('TravelStatusButton — лист на native (#2230)', () => {
  const touch = {} as Parameters<NonNullable<PanResponderCallbacks['onPanResponderRelease']>>[0]
  const gesture = (dy: number, dx = 0): PanResponderGestureState => ({
    stateID: 1,
    moveX: 0,
    moveY: 0,
    x0: 0,
    y0: 0,
    dx,
    dy,
    vx: 0,
    vy: 0,
    numberActiveTouches: 1,
    _accountsForMovesUpTo: 0,
  })

  const openSheet = async () => {
    const createSpy = jest.spyOn(PanResponder, 'create')
    useAuth.mockReturnValue(makeAuthMock(true, '1'))
    await render(<TravelStatusButton {...baseProps} />)
    const config = createSpy.mock.calls.at(-1)?.[0] as PanResponderCallbacks
    createSpy.mockRestore()
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    return config
  }

  it('шапка листа берёт касание на старте и не отдаёт жест на полпути', async () => {
    const config = await openSheet()
    expect(config.onStartShouldSetPanResponder?.(touch, gesture(0))).toBe(true)
    expect(config.onStartShouldSetPanResponderCapture).toBeUndefined()
    expect(config.onPanResponderTerminationRequest?.(touch, gesture(30))).toBe(false)
  })

  it('свайп вниз дальше порога закрывает лист, короткий и вверх — нет', async () => {
    const config = await openSheet()
    await act(() => {
      config.onPanResponderRelease?.(touch, gesture(30))
      config.onPanResponderRelease?.(touch, gesture(-120))
    })
    expect(screen.getByRole('button', { name: 'Планирую' })).toBeTruthy()
    await act(() => {
      config.onPanResponderRelease?.(touch, gesture(120))
    })
    expect(screen.queryByRole('button', { name: 'Планирую' })).toBeNull()
  })

  it('лист статуса — общий нижний лист: касания внутри него держит граница листа', async () => {
    await openSheet()
    expect(screen.getByTestId('bottom-sheet-touch-boundary')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeTruthy()
  })

  it('крестик и выбор статуса работают как раньше', async () => {
    await openSheet()
    await fireEvent.press(screen.getByRole('button', { name: 'Закрыть' }))
    expect(screen.queryByRole('button', { name: 'Планирую' })).toBeNull()

    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Был здесь' }))
    })
    expect(setTravelStatus).toHaveBeenCalledWith(expect.objectContaining({ id: 42, status: 'visited' }), '1')
  })
})

describe('TravelStatusButton — compact режим', () => {
  it('не отображает текстовую метку (только иконка)', async () => {
    await render(<TravelStatusButton {...baseProps} compact />)
    expect(screen.queryByText('Добавить в план')).toBeNull()
    expect(screen.getByRole('button', { name: 'Добавить в план' })).toBeTruthy()
  })

  it('отображает accessibilityLabel текущего статуса', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'planned' })])
    await render(<TravelStatusButton {...baseProps} compact />)
    expect(screen.getByRole('button', { name: 'Планирую' })).toBeTruthy()
  })

  // #3648 — карточка места называет, что именно уйдёт в план (маршрут статьи).
  it('idleAccessibilityLabel называет кнопку до выбора статуса и ведёт к тому же входу', async () => {
    const requireAuth = jest.fn()
    useRequireAuth.mockReturnValue(makeRequireAuthMock(requireAuth))
    await render(
      <TravelStatusButton {...baseProps} compact idleAccessibilityLabel="Добавить маршрут из статьи в план" />,
    )
    expect(screen.queryByRole('button', { name: 'Добавить в план' })).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить маршрут из статьи в план' }))
    expect(requireAuth).toHaveBeenCalledTimes(1)
  })

  it('выбранный статус важнее idleAccessibilityLabel', async () => {
    useTravelStatus.mockReturnValue([currentEntry({ status: 'planned' })])
    await render(
      <TravelStatusButton {...baseProps} compact idleAccessibilityLabel="Добавить маршрут из статьи в план" />,
    )
    expect(screen.getByRole('button', { name: 'Планирую' })).toBeTruthy()
  })

  it('вызывает requireAuth при нажатии неавторизованным', async () => {
    const requireAuth = jest.fn()
    useRequireAuth.mockReturnValue(makeRequireAuthMock(requireAuth))
    useAuth.mockReturnValue(makeAuthMock(false))

    await render(<TravelStatusButton {...baseProps} compact />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    expect(requireAuth).toHaveBeenCalledTimes(1)
  })

  it('на web останавливает click-событие, чтобы карточка не открывалась', async () => {
    Platform.OS = 'web'
    const requireAuth = jest.fn()
    const event = {
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
      nativeEvent: {
        stopPropagation: jest.fn(),
        stopImmediatePropagation: jest.fn(),
      },
    }
    useRequireAuth.mockReturnValue(makeRequireAuthMock(requireAuth))
    useAuth.mockReturnValue(makeAuthMock(false))

    await render(<TravelStatusButton {...baseProps} compact />)
    await fireEvent(screen.getByLabelText('Добавить в план'), 'click', event)

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(event.stopPropagation).toHaveBeenCalledTimes(1)
    expect(event.nativeEvent.stopPropagation).toHaveBeenCalledTimes(1)
    expect(event.nativeEvent.stopImmediatePropagation).toHaveBeenCalledTimes(1)
    expect(requireAuth).toHaveBeenCalledTimes(1)
  })

  it('на mobile web не отменяет touchstart, чтобы браузер сгенерировал click по кнопке', async () => {
    Platform.OS = 'web'
    const touchEvent = {
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
      nativeEvent: {
        stopPropagation: jest.fn(),
        stopImmediatePropagation: jest.fn(),
      },
    }

    await render(<TravelStatusButton {...baseProps} compact />)
    await fireEvent(screen.getByLabelText('Добавить в план'), 'touchStart', touchEvent)

    expect(touchEvent.preventDefault).not.toHaveBeenCalled()
    expect(touchEvent.stopPropagation).toHaveBeenCalledTimes(1)
    expect(touchEvent.nativeEvent.stopPropagation).toHaveBeenCalledTimes(1)
    expect(touchEvent.nativeEvent.stopImmediatePropagation).toHaveBeenCalledTimes(1)
  })

  it('открывает тот же модал у авторизованного пользователя', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '5'))
    await render(<TravelStatusButton {...baseProps} compact />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    expect(screen.getAllByText('Добавить в план').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Был здесь')).toBeTruthy()
  })

  it('выбор статуса в compact-режиме так же вызывает setStatus', async () => {
    useAuth.mockReturnValue(makeAuthMock(true, '5'))

    await render(<TravelStatusButton {...baseProps} compact />)
    await fireEvent.press(screen.getByRole('button', { name: 'Добавить в план' }))
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Хочу поехать' }))
    })

    expect(setTravelStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'wishlist' }),
      '5'
    )
  })
})
