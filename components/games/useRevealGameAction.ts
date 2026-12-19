import { useCallback, useEffect, useRef, useState } from 'react'
import type { ViewInstance } from 'react-native'

import { webBottomChromeInset } from '@/components/layout/bottomChromeInset'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { revealView } from '@/utils/viewFocus'

/**
 * Основное действие раунда (следующий вопрос, ход колоды, финал) появляется
 * после ответа ниже сгиба, а фокус уходит на верх раунда: экран не прокручивается,
 * и на телефоне кнопку накрывает плавающий нижний док (#4295). `reveal()` после
 * следующего рендера прокручивает контейнер с действием в видимую область;
 * `scroll-margin-bottom` резервирует высоту дока и cookie-плашки
 * (`--mt-dock-h`/`--mt-consent-h`), на desktop резерв равен отступу. На native
 * прокрутку ведёт экран приложения (`utils/viewFocus.native.ts`).
 */
export function useRevealGameAction() {
  const actionRef = useRef<ViewInstance>(null)
  const [request, setRequest] = useState(0)

  useEffect(() => {
    if (request === 0) return
    revealView(actionRef, { block: 'nearest', scrollMarginBottom: webBottomChromeInset(DESIGN_TOKENS.spacing.md) })
  }, [request])

  const reveal = useCallback(() => setRequest(count => count + 1), [])
  return [actionRef, reveal] as const
}
