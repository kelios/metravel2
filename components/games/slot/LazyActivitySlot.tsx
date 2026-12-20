import type { LazyActivitySlotProps } from './lazyActivitySlotTypes'

export type { LazyActivitySlotProps } from './lazyActivitySlotTypes'

/**
 * Рамка блока занятий в приложении: раздела игр в приложениях ещё нет (#4276), страница
 * `/games/<slug>` там — заглушка, поэтому блок на квесте, городе квестов и карточке места
 * не рисуется. Web-версия — `LazyActivitySlot.web.tsx`.
 */
export default function LazyActivitySlot(_props: LazyActivitySlotProps): null {
  return null
}
