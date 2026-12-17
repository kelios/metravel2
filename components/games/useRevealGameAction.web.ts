import { useCallback, useEffect, useRef, useState } from 'react'
import type { ViewInstance } from 'react-native'

import { webBottomChromeInset } from '@/components/layout/bottomChromeInset'
import { DESIGN_TOKENS } from '@/constants/designSystem'

/**
 * Основное действие раунда (следующий вопрос, ход колоды, финал) появляется
 * после ответа ниже сгиба, а фокус уходит на верх раунда: экран не прокручивается,
 * и на телефоне кнопку накрывает плавающий нижний док (#4295). `reveal()` после
 * следующего рендера прокручивает контейнер с действием в видимую область;
 * `scroll-margin-bottom` резервирует высоту дока и cookie-плашки
 * (`--mt-dock-h`/`--mt-consent-h`), на desktop резерв равен отступу.
 */
export function useRevealGameAction() {
  const actionRef = useRef<ViewInstance>(null)
  const [request, setRequest] = useState(0)

  useEffect(() => {
    if (request === 0) return
    const node = actionRef.current as unknown as HTMLElement | null
    if (!node || typeof node.scrollIntoView !== 'function') return
    node.style.scrollMarginBottom = webBottomChromeInset(DESIGN_TOKENS.spacing.md)
    node.scrollIntoView({ block: 'nearest' })
  }, [request])

  const reveal = useCallback(() => setRequest(count => count + 1), [])
  return [actionRef, reveal] as const
}
