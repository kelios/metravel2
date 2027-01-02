import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  Platform,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native'

import { useSoftKeyboardInset } from '@/hooks/useSoftKeyboardInset'

/** Зазор между полем ввода и верхом клавиатуры. */
const REVEAL_GAP = 16
/** Порог, ниже которого доскроллить нечего (дребезг измерений). */
const REVEAL_EPSILON = 2
/** Пауза до замера: клавиатура доехала или блок обратной связи вставлен, раскладка ещё в пути. */
const REVEAL_SETTLE_MS = 60

type MeasurableInput = {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void
}

type WindowRect = { y: number; height: number }

function measureWindowRect(node: MeasurableInput): Promise<WindowRect | null> {
  return new Promise((resolve) => {
    if (!node.measureInWindow) return resolve(null)
    node.measureInWindow((_x, y, _width, height) => {
      resolve(Number.isFinite(y) && Number.isFinite(height) ? { y, height } : null)
    })
  })
}

/**
 * Клавиатура и поле ответа квеста.
 *
 * Перекрытие корневого окна даёт useSoftKeyboardInset. Резерв оставляем
 * только в содержимом ScrollView, чтобы поле можно было поднять над клавиатурой
 * без повторного сжатия области чтения на iOS.
 *
 * Раскрытие поля ответа и обратной связи по нему — обязанность только этого
 * хука. Поле он доматывает над открытой клавиатурой; обратную связь под полем
 * (ошибка, пауза, подсказка, приглашение пропустить шаг) — всегда, когда она
 * появляется: над клавиатурой, если та открыта (#1072), и над нижним краем
 * области прокрутки, если закрыта (#2271: на web и тап по «Проверить», и Enter
 * снимают фокус, клавиатура уходит — это основной путь, а на desktop области
 * прокрутки снизу подпирает футер). Поле при этом не уезжает за верх области
 * прокрутки — игрок видит и то, что ввёл, и вердикт. Клавиатуру хук не прячет:
 * после неверного ответа игрок вводит следующий.
 *
 * `bottomChromePx` — перекрытие области чтения снизу: измеренный dock на
 * native, dock и видимые нижние уведомления на web. Вердикт раскрывается
 * над всей занятой полосой (замер Android, #2271).
 */
export function useQuestKeyboardReveal(scrollRef: React.RefObject<ScrollViewInstance | null>, bottomChromePx = 0, stepKey?: string | null) {
  const { height: windowHeight } = useWindowDimensions()
  const { rootBottomOverlap: keyboardInset } = useSoftKeyboardInset()

  const keyboardInsetRef = useRef(keyboardInset)
  keyboardInsetRef.current = keyboardInset
  const windowHeightRef = useRef(windowHeight)
  windowHeightRef.current = windowHeight
  const bottomChromeRef = useRef(bottomChromePx)
  bottomChromeRef.current = bottomChromePx

  const scrollOffsetRef = useRef(0)
  const subscriptionGroup = useRef<MeasurableInput | null>(null)
  const focusedInputRef = useRef<MeasurableInput | null>(null)
  // Поле ответа, к которому относится обратная связь: фокус к её появлению уже
  // снят (blur на отправке), а верхняя граница раскрытия считается по полю.
  const answerInputRef = useRef<MeasurableInput | null>(null)
  const feedbackEndRef = useRef<MeasurableInput | null>(null)
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const measurementGeneration = useRef(0)
  // Reset before the new card's passive feedback report, including steps without
  // a text input. SSR has no layout work; native/web commits use a layout effect.
  const useStepResetEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect
  useStepResetEffect(() => {
    const generation = measurementGeneration
    generation.current += 1
    subscriptionGroup.current = null
    focusedInputRef.current = null
    answerInputRef.current = null
    feedbackEndRef.current = null
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = null
    return () => { generation.current += 1 }
  }, [stepKey])

  const handleContentScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = event.nativeEvent?.contentOffset?.y ?? 0
  }, [])

  // `freshFeedback` — обратная связь появилась только что, в этой сессии шага
  // (отказ, тап по подсказке): её раскрываем и без клавиатуры. Начальное
  // состояние шага (подсказка/попытки из сохранённого прогресса) без клавиатуры
  // экран не двигает — иначе он уезжал вниз сразу после входа на шаг.
  const revealActiveField = useCallback((freshFeedback = false) => {
    const generation = measurementGeneration.current
    const group = subscriptionGroup.current
    const feedbackEnd = group ? null : feedbackEndRef.current
    const input = group ?? focusedInputRef.current ?? (feedbackEnd ? answerInputRef.current : null)
    const scroll = scrollRef.current
    if (!input || !scroll) return
    // Одно поле без клавиатуры уже там, где игрок по нему кликнул.
    if (keyboardInsetRef.current <= 0 && !(feedbackEnd && freshFeedback)) return

    // Ref ScrollView и в RN, и в RNW — сам хост-узел с методами прокрутки,
    // поэтому `measureInWindow` у него есть, хотя в типах ScrollView его нет.
    void Promise.all([
      measureWindowRect(input),
      measureWindowRect(scroll as unknown as MeasurableInput),
      feedbackEnd ? measureWindowRect(feedbackEnd) : null,
    ]).then(([inputRect, viewportRect, feedbackRect]) => {
      if (!inputRect || generation !== measurementGeneration.current || scrollRef.current !== scroll) return
      // Видимый низ — самый высокий из: верха клавиатуры, верха нижней панели
      // поверх области прокрутки и низа самой области (под ней футер на desktop).
      const aboveChrome = windowHeightRef.current - Math.max(keyboardInsetRef.current, bottomChromeRef.current)
      const visibleBottom = viewportRect
        ? Math.min(aboveChrome, viewportRect.y + viewportRect.height)
        : aboveChrome
      const inputDelta = inputRect.y + inputRect.height + REVEAL_GAP - visibleBottom
      // Низ обратной связи — над клавиатурой, но не ценой поля: верх поля
      // остаётся в области прокрутки, а само поле видно в любом случае.
      const answerDelta = feedbackRect && viewportRect
        ? Math.max(
          inputDelta,
          Math.min(
            feedbackRect.y + feedbackRect.height + REVEAL_GAP - visibleBottom,
            inputRect.y - viewportRect.y - REVEAL_GAP,
          ),
        )
        : inputDelta
      let delta = Math.max(0, answerDelta)
      if (group && viewportRect) {
        // Поле почты начинается у верха группы, под ним может вырасти длинная ошибка.
        // Если верх поля скрыт, возвращаем его даже при видимом низе группы.
        const top = inputRect.y - viewportRect.y
        if (top < 0) delta = top - REVEAL_GAP
        else if (inputRect.y + inputRect.height <= visibleBottom) return
        else delta = Math.min(inputDelta, Math.max(0, top - REVEAL_GAP))
      }
      const y = Math.max(0, scrollOffsetRef.current + delta)
      if (Math.abs(y - scrollOffsetRef.current) <= REVEAL_EPSILON) return
      scroll.scrollTo({ y, animated: true })
    })
  }, [scrollRef])

  // Подписка доступна и на вступлении, где нет поля ответа. При переходе
  // к ней сохраняем вердикт для возврата, но не даём ему перехватить прокрутку.
  const subscriptionHandlers = useMemo(() => ({
    onFocus(group: MeasurableInput) {
      measurementGeneration.current += 1
      subscriptionGroup.current = group
      focusedInputRef.current = null
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
      feedbackTimerRef.current = null
      revealActiveField()
    },
    onLayout(group: MeasurableInput) {
      if (subscriptionGroup.current !== group) return
      measurementGeneration.current += 1
      revealActiveField()
    },
    onBlur(group: MeasurableInput) {
      if (subscriptionGroup.current !== group) return
      measurementGeneration.current += 1
      subscriptionGroup.current = null
    },
  }), [revealActiveField])

  const handleInputFocus = useCallback(
    (node: MeasurableInput | null) => {
      measurementGeneration.current += 1
      subscriptionGroup.current = null
      focusedInputRef.current = node
      if (node) answerInputRef.current = node
      // Клавиатура ещё выезжает — меряем после её появления (эффект ниже), а этот
      // прогон помогает, когда клавиатура уже открыта и меняется только фокус.
      revealActiveField()
    },
    [revealActiveField],
  )

  const handleInputBlur = useCallback(() => {
    if (subscriptionGroup.current) return
    measurementGeneration.current += 1
    focusedInputRef.current = null
  }, [])

  /**
   * Под полем появилась, сменилась или исчезла обратная связь по ответу.
   * `node` — метка конца этой обратной связи (null — её нет, раскрываем одно поле),
   * `input` — поле ответа, к которому она относится; `fresh` — появилась в этой
   * сессии шага, а не пришла с сохранённым прогрессом при входе на шаг.
   */
  const handleAnswerFeedback = useCallback(
    (node: MeasurableInput | null, input?: MeasurableInput | null, fresh = true) => {
      feedbackEndRef.current = node
      if (input) answerInputRef.current = input
      if (subscriptionGroup.current) return
      measurementGeneration.current += 1
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
      // Первая буква может убрать ошибку и отменить ещё не завершённый
      // замер клавиатуры. После смены раскладки раскрываем оставшееся поле.
      const needsReveal = node || (focusedInputRef.current && keyboardInsetRef.current > 0)
      feedbackTimerRef.current = needsReveal ? setTimeout(() => revealActiveField(fresh), REVEAL_SETTLE_MS) : null
    },
    [revealActiveField],
  )

  useEffect(
    () => () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
    },
    [],
  )

  // Клавиатура доехала (native) или visual viewport ужался (web) — только теперь
  // известно реальное перекрытие, поэтому доматываем поле именно здесь.
  useEffect(() => {
    if (keyboardInset <= 0) return
    // Фокус мог уйти в подписку и уже сняться до конца анимации.
    const generation = measurementGeneration.current
    const id = setTimeout(() => {
      if (measurementGeneration.current === generation) revealActiveField()
    }, REVEAL_SETTLE_MS)
    return () => clearTimeout(id)
  }, [keyboardInset, revealActiveField])

  return { keyboardInset, handleContentScroll, handleInputFocus, handleInputBlur, handleAnswerFeedback, subscriptionHandlers }
}
