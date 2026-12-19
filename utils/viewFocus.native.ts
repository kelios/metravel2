import type { RefObject } from 'react'
import { AccessibilityInfo, findNodeHandle } from 'react-native'

/**
 * Native-версия `viewFocus.web.ts`. У `View` на Android и iOS нет фокуса
 * клавиатуры: переход раунда объявляется переводом фокуса доступности
 * (VoiceOver/TalkBack) на узел.
 */
type ViewRef = RefObject<unknown>

export function focusView(ref: ViewRef, _options: { preventScroll?: boolean } = {}): void {
  const tag = ref.current ? findNodeHandle(ref.current as Parameters<typeof findNodeHandle>[0]) : null
  if (tag) AccessibilityInfo.setAccessibilityFocus(tag)
}

/**
 * Прокрутку к узлу на native ведёт владелец `ScrollView` экрана; у игр своего
 * нативного экрана пока нет (#4276), поэтому здесь ничего не делается.
 */
export function revealView(_ref: ViewRef, _options: { block: 'start' | 'nearest'; scrollMarginBottom?: string }): void {}
