/**
 * #1072: раскрытие над клавиатурой — обязанность одного хука. Поле ответа он
 * доматывал только на фокусе, а блок «Неверный ответ» с «Подсказкой» и
 * «Пропустить», появившийся ПОСЛЕ отправки при открытой клавиатуре, оставался
 * под ней. Кейсы держат оба события раздельно: старый автоскролл на фокус и
 * новое раскрытие обратной связи, плюс гарантию «поле не уезжает за верх».
 */
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native'
import { Keyboard, Platform, useWindowDimensions, type ScrollView } from 'react-native'

import { useQuestKeyboardReveal } from '@/components/quests/hooks/useQuestKeyboardReveal'
import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'
import { useBottomChromeReservePx } from '@/components/layout/bottomChromeInset'
import { releaseBottomChromeReserve, resetBottomChromeReserve, setBottomChromeReserve } from '@/utils/bottomChromeReserve'

jest.mock('react-native-safe-area-context', () => {
  const React = require('react')
  const insetValue = { top: 0, right: 0, bottom: 24, left: 0 }
  const mod = {
    __esModule: true,
    SafeAreaProvider: ({ children }: any) => children,
    SafeAreaView: ({ children }: any) => children,
    SafeAreaInsetsContext: React.createContext(insetValue),
    useSafeAreaInsets: () => insetValue,
  }
  return { ...mod, default: mod }
})

jest.mock('@/utils/questAnswerTelemetry', () => ({
  recordQuestAnswerAttempt: jest.fn(),
}))

const NAV_BAR_INSET = 24
const KEYBOARD_HEIGHT = 300
const GAP = 16
const VIEWPORT_TOP = 80
const INPUT_HEIGHT = 48
const SETTLE_MS = 60

// Высота окна — та же, что видит хук (jest-сетап подменяет useWindowDimensions).
let windowHeight: number
let visibleBottom: number
beforeAll(async () => {
  const measurement = await renderHook(() => useWindowDimensions())
  try {
    windowHeight = measurement.result.current.height
    visibleBottom = windowHeight - KEYBOARD_HEIGHT - NAV_BAR_INSET
  } finally {
    await measurement.unmount()
  }
})

const measurable = (y: number, height = 0) => ({
  measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, y, 300, height),
})

describe('useQuestKeyboardReveal (#1072)', () => {
  const originalOS = Platform.OS
  let listeners: Record<string, (e: any) => void>
  let scrollTo: jest.Mock

  const setup = async (viewportBottom = windowHeight, bottomChromePx = 0) => {
    scrollTo = jest.fn()
    const scrollRef = {
      current: { scrollTo, ...measurable(VIEWPORT_TOP, viewportBottom - VIEWPORT_TOP) } as unknown as ScrollView,
    }
    return await renderHook(() => useQuestKeyboardReveal(scrollRef, bottomChromePx))
  }

  const openKeyboard = async () => {
    // Таймер раскрытия ставит эффект на новый inset — он виден только после
    // коммита, поэтому часы двигаем вторым проходом.
    await act(() => {
      listeners.keyboardDidShow?.({ endCoordinates: { height: KEYBOARD_HEIGHT } })
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS)
    })
  }

  beforeAll(() => {
    Platform.OS = 'android'
  })

  afterAll(() => {
    Platform.OS = originalOS
  })

  beforeEach(() => {
    jest.useFakeTimers()
    listeners = {}
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, cb: (e: any) => void) => {
      listeners[event] = cb
      return { remove: jest.fn() }
    }) as any)
  })

  afterEach(() => {
    resetBottomChromeReserve()
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('учитывает открытую до монтирования клавиатуру, её рост и вердикт после blur и hide', async () => {
    const initialHeight = KEYBOARD_HEIGHT - 50
    jest.spyOn(Keyboard, 'metrics').mockReturnValue({
      screenX: 0, screenY: windowHeight - initialHeight - NAV_BAR_INSET, width: 390, height: initialHeight,
    })
    const { result } = await setup()
    expect(result.current.keyboardInset).toBe(initialHeight + NAV_BAR_INSET)
    expect(Keyboard.addListener).toHaveBeenCalledTimes(2)
    const input = measurable(visibleBottom + 50 - INPUT_HEIGHT - GAP, INPUT_HEIGHT)
    await act(() => result.current.handleInputFocus(input))
    expect(scrollTo).not.toHaveBeenCalled()

    await openKeyboard()
    expect(result.current.keyboardInset).toBe(KEYBOARD_HEIGHT + NAV_BAR_INSET)
    expect(scrollTo.mock.calls).toEqual([[{ y: 50, animated: true }]])

    await act(() => {
      result.current.handleInputBlur()
      listeners.keyboardDidHide({})
    })
    expect(result.current.keyboardInset).toBe(0)
    await act(() => result.current.handleAnswerFeedback(measurable(windowHeight + 20)))
    await act(async () => { await jest.advanceTimersByTimeAsync(SETTLE_MS) })
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 20 + GAP, animated: true })
  })

  it('iOS cross-fade не резервирует всё окно при первом и повторном замере и keyboardDidShow', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios')
    const crossFade = { screenX: 0, screenY: 0, width: 375, height: 667 }
    const visible = { ...crossFade, screenY: 367, height: 300 }
    const metrics = jest.spyOn(Keyboard, 'metrics').mockReturnValue(crossFade)
    const heights: number[] = []
    const scrollRef = { current: null }
    const first = await renderHook(() => {
      const { keyboardInset } = useQuestKeyboardReveal(scrollRef)
      heights.push(keyboardInset)
      return keyboardInset
    })
    expect(heights[0]).toBe(0)
    await first.unmount()

    metrics.mockReturnValueOnce(visible)
    const { result } = await setup()
    expect(result.current.keyboardInset).toBe(0)
    await act(() => listeners.keyboardDidShow({ endCoordinates: visible }))
    expect(result.current.keyboardInset).toBe(300)
    await act(() => listeners.keyboardDidShow({ endCoordinates: crossFade }))
    expect(result.current.keyboardInset).toBe(0)
  })

  it('возвращает скрытый верх почты с зазором и не двигает полностью видимую группу', async () => {
    const { result } = await setup(360)
    await act(() => listeners.keyboardDidShow({ endCoordinates: { height: windowHeight - 360 - NAV_BAR_INSET } }))
    await act(() => result.current.handleContentScroll({
      nativeEvent: { contentOffset: { y: 300 } },
    } as Parameters<typeof result.current.handleContentScroll>[0]))
    const { subscriptionHandlers } = result.current
    await act(() => subscriptionHandlers.onFocus(measurable(70, 44)))
    expect(scrollTo.mock.calls).toEqual([[{ y: 274, animated: true }]])
    scrollTo.mockClear()
    await act(() => subscriptionHandlers.onFocus(measurable(VIEWPORT_TOP, 44)))
    await act(() => subscriptionHandlers.onFocus(measurable(180, 44)))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('раскрывает ответ, даже если первая буква сняла ошибку до замера клавиатуры', async () => {
    const { result } = await setup()
    const answer = measurable(visibleBottom + 20, INPUT_HEIGHT)
    await act(() => result.current.handleAnswerFeedback(measurable(windowHeight), answer))
    await act(() => result.current.handleInputFocus(answer))
    await act(() => listeners.keyboardDidShow({ endCoordinates: { height: KEYBOARD_HEIGHT } }))
    await act(() => result.current.handleAnswerFeedback(null))
    await act(async () => { await jest.advanceTimersByTimeAsync(SETTLE_MS) })
    expect(scrollTo.mock.calls).toEqual([[{ y: 20 + INPUT_HEIGHT + GAP, animated: true }]])
  })

  it('на вступлении раскрывает почту и рост ошибки, ограничивает подъём верхом поля', async () => {
    const { result } = await setup()
    const { subscriptionHandlers } = result.current
    const top = visibleBottom - INPUT_HEIGHT - GAP
    let height = INPUT_HEIGHT
    const group = { measureInWindow: jest.fn((callback: (x: number, y: number, w: number, h: number) => void) => {
      callback(0, top, 300, height)
    }) }
    await act(() => subscriptionHandlers.onFocus(group))
    await openKeyboard()
    expect(group.measureInWindow).toHaveBeenCalledTimes(1)
    expect(scrollTo).not.toHaveBeenCalled()
    height += 40
    await act(() => subscriptionHandlers.onLayout(group))
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 40, animated: true })
    height += windowHeight
    await act(() => subscriptionHandlers.onLayout(group))
    expect(scrollTo).toHaveBeenLastCalledWith({ y: top - VIEWPORT_TOP - GAP, animated: true })
    await act(() => subscriptionHandlers.onBlur(group))
    await act(() => subscriptionHandlers.onLayout(group))
    expect(group.measureInWindow).toHaveBeenCalledTimes(3)
  })

  it('фокус почты отменяет замер ответа и таймер вердикта, сохраняет вердикт для возврата', async () => {
    const { result } = await setup()
    await openKeyboard()
    let finish!: (x: number, y: number, width: number, height: number) => void
    const answer = measurable(visibleBottom - 140, INPUT_HEIGHT)
    const group = measurable(visibleBottom + 20, INPUT_HEIGHT)
    const { subscriptionHandlers } = result.current
    await act(() => result.current.handleInputFocus({ measureInWindow: callback => { finish = callback } }))
    await act(() => result.current.handleAnswerFeedback(measurable(visibleBottom + 35), answer))
    await act(() => subscriptionHandlers.onFocus(group))
    await act(async () => {
      finish(0, windowHeight, 300, INPUT_HEIGHT)
      await jest.advanceTimersByTimeAsync(SETTLE_MS)
    })
    expect(scrollTo.mock.calls).toEqual([[{ y: 20 + INPUT_HEIGHT + GAP, animated: true }]])
    await act(() => result.current.handleAnswerFeedback(measurable(visibleBottom + 40), answer))
    await act(async () => { await jest.advanceTimersByTimeAsync(SETTLE_MS) })
    expect(scrollTo).toHaveBeenCalledTimes(1)
    await act(() => subscriptionHandlers.onBlur(group))
    await act(() => result.current.handleInputFocus(answer))
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 40 + GAP, animated: true })
  })

  it('переход в почту и blur до конца анимации клавиатуры не возвращают к вердикту', async () => {
    const { result } = await setup()
    const { subscriptionHandlers } = result.current
    const answer = measurable(visibleBottom - 140, INPUT_HEIGHT)
    const group = measurable(visibleBottom - INPUT_HEIGHT - GAP, INPUT_HEIGHT)
    await act(() => result.current.handleAnswerFeedback(measurable(visibleBottom + 40), answer))
    await act(() => listeners.keyboardDidShow({ endCoordinates: { height: KEYBOARD_HEIGHT } }))
    await act(() => subscriptionHandlers.onFocus(group))
    await act(() => subscriptionHandlers.onBlur(group))
    await act(async () => { await jest.advanceTimersByTimeAsync(SETTLE_MS) })
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it.each(['blur', 'step', 'unmount'])('отменяет замер почты при %s', async reason => {
    const scrollTo = jest.fn()
    const scrollRef = { current: { scrollTo, ...measurable(VIEWPORT_TOP, windowHeight - VIEWPORT_TOP) } as unknown as ScrollView }
    const { result, rerender, unmount } = await renderHook(({ step }) => useQuestKeyboardReveal(scrollRef, 0, step), {
      initialProps: { step: 'intro' },
    })
    await openKeyboard()
    let finish!: (x: number, y: number, width: number, height: number) => void
    const group = { measureInWindow: jest.fn((callback: typeof finish) => { finish = callback }) }
    const { subscriptionHandlers } = result.current
    await act(() => subscriptionHandlers.onFocus(group))
    if (reason === 'step') await rerender({ step: 'answer' })
    else if (reason === 'unmount') await unmount()
    else await act(() => subscriptionHandlers.onBlur(group))
    await act(async () => { finish(0, windowHeight, 300, INPUT_HEIGHT) })
    if (reason !== 'unmount') await act(() => subscriptionHandlers.onLayout(group))
    expect(group.measureInWindow).toHaveBeenCalledTimes(1)
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('на фокусе доматывает поле над клавиатурой, как и раньше', async () => {
    const { result } = await setup()
    const inputY = visibleBottom + 100

    await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
    await openKeyboard()

    expect(result.current.keyboardInset).toBe(KEYBOARD_HEIGHT + NAV_BAR_INSET)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 100 + INPUT_HEIGHT + GAP, animated: true })
  })

  it('смена шага без TextInput отменяет старые refs и незавершённый замер', async () => {
    const scrollTo = jest.fn()
    const scrollRef = { current: { scrollTo, ...measurable(VIEWPORT_TOP, windowHeight - VIEWPORT_TOP) } as unknown as ScrollView }
    let finishInputMeasure!: (x: number, y: number, width: number, height: number) => void
    const input = { measureInWindow: jest.fn((callback: typeof finishInputMeasure) => { finishInputMeasure = callback }) }
    const { result, rerender } = await renderHook(({ step }) => useQuestKeyboardReveal(scrollRef, 0, step), {
      initialProps: { step: 'answer' },
    })
    await act(() => result.current.handleInputFocus(input))
    await openKeyboard()
    expect(input.measureInWindow).toHaveBeenCalledTimes(1)
    await rerender({ step: 'no-input' })
    await act(async () => { finishInputMeasure(0, visibleBottom + 100, 300, INPUT_HEIGHT) })
    expect(scrollTo).not.toHaveBeenCalled()

    await act(() => result.current.handleAnswerFeedback(measurable(windowHeight + 100), null, true))
    await act(async () => { await jest.advanceTimersByTimeAsync(SETTLE_MS) })
    expect(input.measureInWindow).toHaveBeenCalledTimes(1)
    expect(scrollTo).not.toHaveBeenCalled()

    await act(() => {
      result.current.handleAnswerFeedback(null)
      result.current.handleInputFocus(measurable(visibleBottom + 50, INPUT_HEIGHT))
    })
    await act(async () => { await Promise.resolve() })
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 50 + INPUT_HEIGHT + GAP, animated: true })
  })

  it('после неверного ответа при открытой клавиатуре раскрывает блок ошибки и действия под полем', async () => {
    const { result } = await setup()
    // Поле уже стоит над клавиатурой — фокусный автоскролл ничего не делает.
    const inputY = visibleBottom - GAP - INPUT_HEIGHT
    await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
    await openKeyboard()
    expect(scrollTo).not.toHaveBeenCalled()

    // «Неверный ответ» + «Подсказка · Пропустить» — 120px под полем.
    const feedbackBottom = inputY + INPUT_HEIGHT + 120
    await act(() => result.current.handleAnswerFeedback(measurable(feedbackBottom)))
    expect(scrollTo).not.toHaveBeenCalled()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS)
    })

    const delta = feedbackBottom + GAP - visibleBottom
    expect(scrollTo).toHaveBeenLastCalledWith({ y: delta, animated: true })
    // Низ обратной связи над клавиатурой, а поле осталось в области прокрутки.
    expect(feedbackBottom - delta + GAP).toBeLessThanOrEqual(visibleBottom)
    expect(inputY - delta).toBeGreaterThanOrEqual(VIEWPORT_TOP + GAP)
  })

  it('высокую обратную связь раскрывает ровно до упора поля в верх области прокрутки', async () => {
    const { result } = await setup()
    const inputY = visibleBottom - GAP - INPUT_HEIGHT
    await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
    await openKeyboard()

    // Раскрытая длинная подсказка: целиком над клавиатурой вместе с полем не влезает.
    await act(() => result.current.handleAnswerFeedback(measurable(inputY + windowHeight)))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS)
    })

    expect(scrollTo).toHaveBeenLastCalledWith({ y: inputY - VIEWPORT_TOP - GAP, animated: true })
  })

  it('при закрытой клавиатуре видимую обратную связь не трогает, а на следующем фокусе раскрывает поле вместе с ней', async () => {
    const { result } = await setup()
    const inputY = visibleBottom - GAP - INPUT_HEIGHT
    const feedbackBottom = inputY + INPUT_HEIGHT + 120

    await act(() => result.current.handleAnswerFeedback(measurable(feedbackBottom)))
    await act(async () => {
      await jest.advanceTimersByTimeAsync(SETTLE_MS)
    })
    expect(scrollTo).not.toHaveBeenCalled()

    await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
    await openKeyboard()

    expect(scrollTo).toHaveBeenLastCalledWith({ y: feedbackBottom + GAP - visibleBottom, animated: true })
  })

  describe('без клавиатуры (#2271)', () => {
    // Desktop 1280×800: под областью прокрутки футер, её низ выше низа окна.
    // windowHeight снимается в beforeAll, поэтому граница считается уже перед тестом.
    let viewportBottom: number
    let inputY: number
    beforeEach(() => {
      viewportBottom = windowHeight - 100
      inputY = viewportBottom - 200
    })

    const showFeedback = async (
      result: { current: ReturnType<typeof useQuestKeyboardReveal> },
      feedbackBottom: number,
      input: ReturnType<typeof measurable> | null = measurable(inputY, INPUT_HEIGHT),
    ) => {
      await act(() => result.current.handleAnswerFeedback(measurable(feedbackBottom), input))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(SETTLE_MS)
      })
    }

    it('вердикт под нижним краем области прокрутки доматывается ровно до него', async () => {
      const { result } = await setup(viewportBottom)
      const feedbackBottom = viewportBottom + 35

      await showFeedback(result, feedbackBottom)

      expect(scrollTo).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 35 + GAP, animated: true })
    })

    it('видимый вердикт не дёргает экран', async () => {
      const { result } = await setup(viewportBottom)

      await showFeedback(result, viewportBottom - GAP - 10)

      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('фокус снят отправкой — вердикт раскрывается по последнему полю ответа', async () => {
      const { result } = await setup(viewportBottom)
      await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
      await act(() => result.current.handleInputBlur())

      await showFeedback(result, viewportBottom + 60, null)

      expect(scrollTo).toHaveBeenLastCalledWith({ y: 60 + GAP, animated: true })
    })

    it('высокий вердикт не уводит поле за верх области прокрутки', async () => {
      const { result } = await setup(viewportBottom)

      await showFeedback(result, viewportBottom + windowHeight)

      expect(scrollTo).toHaveBeenLastCalledWith({ y: inputY - VIEWPORT_TOP - GAP, animated: true })
    })

    it('на телефоне вердикт не прячется под нижней панелью поверх области прокрутки', async () => {
      // Android-замер: ScrollView до 2154 px, панель навигации поверх неё с 1982 px.
      const dock = 86
      const { result } = await setup(windowHeight, dock)
      const feedbackBottom = windowHeight - dock + 20

      await showFeedback(result, feedbackBottom, measurable(windowHeight - dock - 300, INPUT_HEIGHT))

      expect(scrollTo).toHaveBeenLastCalledWith({ y: 20 + GAP, animated: true })
    })

    it('reveals fresh web feedback above the full live notification extent instead of only the dock', async () => {
      const platform = jest.replaceProperty(Platform, 'OS', 'web')
      const rect = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return { height: this.hasAttribute('data-mt-dock-measure') ? 56 : 0 } as DOMRect
      })
      const scrollTo = jest.fn()
      const scrollRef = { current: { scrollTo, ...measurable(VIEWPORT_TOP, windowHeight - VIEWPORT_TOP) } as unknown as ScrollView }
      const hook = await renderHook(() => useQuestKeyboardReveal(scrollRef, useBottomChromeReservePx()))
      try {
        // 56px dock + two 8px gaps + a 60px network banner.
        await act(() => setBottomChromeReserve('network-status', 132))
        const feedbackBottom = windowHeight - 66
        const input = measurable(windowHeight - 356, INPUT_HEIGHT)
        await showFeedback(hook.result, feedbackBottom, input)
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 82, animated: true })
        expect(feedbackBottom - 82 + GAP).toBeLessThanOrEqual(windowHeight - 132)
        await act(() => releaseBottomChromeReserve('network-status'))
        await showFeedback(hook.result, feedbackBottom, input)
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 6, animated: true })
      } finally {
        await hook.unmount()
        rect.mockRestore()
        platform.restore()
      }
    })

    it('начальная обратная связь шага (из сохранённого прогресса) экран без клавиатуры не двигает', async () => {
      const { result } = await setup(viewportBottom)

      await act(() => result.current.handleAnswerFeedback(measurable(viewportBottom + 300), measurable(inputY, INPUT_HEIGHT), false))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(SETTLE_MS)
      })

      expect(scrollTo).not.toHaveBeenCalled()
    })

    it('фокус на поле без клавиатуры ничего не доматывает', async () => {
      const { result } = await setup(viewportBottom)
      await act(() => result.current.handleInputFocus(measurable(viewportBottom + 50, INPUT_HEIGHT)))
      await act(async () => {
        await jest.advanceTimersByTimeAsync(SETTLE_MS)
      })

      expect(scrollTo).not.toHaveBeenCalled()
    })
  })

  it('без обратной связи (null) фокус раскрывает только поле', async () => {
    const { result } = await setup()
    const inputY = visibleBottom - GAP - INPUT_HEIGHT

    await act(() => result.current.handleAnswerFeedback(measurable(inputY + INPUT_HEIGHT + 120)))
    await act(() => result.current.handleAnswerFeedback(null))
    await act(() => result.current.handleInputFocus(measurable(inputY, INPUT_HEIGHT)))
    await openKeyboard()

    expect(scrollTo).not.toHaveBeenCalled()
  })
})

describe('QuestStepCard отдаёт обратную связь по ответу владельцу раскрытия (#1072)', () => {
  const colors = getThemedColors(false) as any
  const styles = createQuestWizardStyles(colors, true, 390)

  const renderCard = async (overrides: Record<string, unknown> = {}) => {
    const props = {
      colors,
      styles,
      step: {
        id: 'clue-1',
        title: 'Улика 1',
        location: 'Брест',
        story: 'История',
        task: 'Какое слово на табличке?',
        hint: 'Смотрите над входом',
        lat: 52.09,
        lng: 23.68,
        inputType: 'text' as const,
        answer: buildAnswerChecker('exact', 'крепость'),
      },
      index: 1,
      attempts: 0,
      hintVisible: false,
      continueLabel: 'Дальше',
      onContinue: jest.fn(),
      onSubmit: jest.fn(),
      onWrongAttempt: jest.fn(),
      onToggleHint: jest.fn(),
      onSkip: jest.fn(),
      onSkipFarStep: jest.fn(),
      onSkipStuckStep: jest.fn(),
      questNumericId: 1072,
      showMap: false,
      onToggleMap: jest.fn(),
      showLocationControls: false,
      onAnswerFeedback: jest.fn(),
      ...overrides,
    } as any
    return { ...await render(<QuestStepCard {...props} />), props }
  }

  afterEach(async () => {
    await cleanup()
  })

  it('без обратной связи сообщает null, после неверного ответа — метку её конца', async () => {
    const screen = await renderCard()
    const onAnswerFeedback = screen.props.onAnswerFeedback as jest.Mock
    expect(onAnswerFeedback).toHaveBeenLastCalledWith(null)

    await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), 'мост')
    await fireEvent.press(screen.getByTestId('quest-step-check'))

    expect(screen.getByText('Неверный ответ')).toBeTruthy()
    expect(onAnswerFeedback.mock.calls.at(-1)?.[0]).toBeTruthy()
    // Поле ответа — для верхней границы раскрытия: фокус к этому моменту снят (#2271).
    expect(onAnswerFeedback.mock.calls.at(-1)?.[1]).toBeTruthy()
  })

  it('повторный отказ с тем же текстом ошибки снова отдаёт метку — игрок мог отмотать вверх', async () => {
    const screen = await renderCard()
    const onAnswerFeedback = screen.props.onAnswerFeedback as jest.Mock
    await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), 'мост')
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    await screen.rerender(<QuestStepCard {...screen.props} attempts={1} />)
    onAnswerFeedback.mockClear()

    await fireEvent.press(screen.getByTestId('quest-step-check'))
    await screen.rerender(<QuestStepCard {...screen.props} attempts={2} />)

    expect(onAnswerFeedback).toHaveBeenCalledTimes(1)
    expect(onAnswerFeedback.mock.calls[0][0]).toBeTruthy()
  })

  it.each([
    ['раскрытой подсказкой', { hintVisible: true }],
    ['третьей попыткой', { attempts: 3 }],
  ])('вход на шаг с %s из прогресса — начальное состояние, не свежая обратная связь (#2271)', async (_label, state) => {
    const screen = await renderCard(state)
    const onAnswerFeedback = screen.props.onAnswerFeedback as jest.Mock

    expect(onAnswerFeedback).toHaveBeenCalledTimes(1)
    expect(onAnswerFeedback.mock.calls[0][0]).toBeTruthy()
    expect(onAnswerFeedback.mock.calls[0][2]).toBe(false)
  })

  it('тот же серверный feedback и новый callback не запускают свежий scroll, новая попытка запускает', async () => {
    const screen = await renderCard({ attempts: 3, hintVisible: true })
    const onAnswerFeedback = jest.fn()
    await screen.rerender(<QuestStepCard {...screen.props} onAnswerFeedback={onAnswerFeedback} />)
    expect(onAnswerFeedback).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), false)
    onAnswerFeedback.mockClear()
    await screen.rerender(<QuestStepCard {...screen.props} onAnswerFeedback={onAnswerFeedback} attempts={4} />)
    expect(onAnswerFeedback).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), true)
  })

  it('раскрытая подсказка — тоже обратная связь: метка переезжает за неё', async () => {
    const screen = await renderCard()
    const onAnswerFeedback = screen.props.onAnswerFeedback as jest.Mock
    onAnswerFeedback.mockClear()

    await screen.rerender(<QuestStepCard {...screen.props} hintVisible />)

    expect(onAnswerFeedback).toHaveBeenCalledTimes(1)
    expect(onAnswerFeedback.mock.calls[0][0]).toBeTruthy()
    expect(onAnswerFeedback.mock.calls[0][2]).toBe(true)
  })
})
