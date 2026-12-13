import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRICS } from '@/constants/layout'
import { buildBreakpointLayoutCss, defineBreakpointLayout } from '@/utils/breakpointLayout'

/**
 * Ссылки на соседние каталоги в режиме `adaptive`: на телефоне — чипы, с 768 px —
 * текстовые ссылки в одну строку (как `inline` в ряду управления `/search`).
 *
 * Нужен шапке хаба `/travelsby`: четыре чипа занимают ~455 px и не помещаются в
 * её ряд рядом с заголовком на 1440 px; текстовые ссылки занимают ~370 px.
 *
 * Статический HTML несёт телефонную сторону, поэтому значения по ширине заданы
 * здесь один раз: React читает их по живой ширине, первый кадр —
 * `CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS`, который выводит экран с этим режимом
 * (хаб — в составе `BELARUS_HUB_FIRST_FRAME_CSS`). Сам компонент `<style>` не
 * рендерит: он общий с native, а там такого узла нет.
 * Фон и скругление чипа остаются: без рамки на фоне шапки их не видно.
 */
const { spacing } = DESIGN_TOKENS

export const CATALOG_ENTRY_LINKS_LAYOUT = defineBreakpointLayout({
  scope: 'catalogEntryLinks',
  minWidth: METRICS.breakpoints.tablet,
  blocks: {
    group: {
      narrow: { flexWrap: 'wrap', gap: spacing.xs, paddingLeft: spacing.sm, paddingRight: spacing.sm },
      wide: { flexWrap: 'nowrap', gap: 0, paddingLeft: 0, paddingRight: 0 },
    },
    link: {
      narrow: { paddingLeft: spacing.sm, paddingRight: spacing.sm, borderWidth: 1 },
      wide: { paddingLeft: spacing.xs, paddingRight: spacing.xs, borderWidth: 0 },
    },
    linkText: { narrow: { textDecorationLine: 'none' }, wide: { textDecorationLine: 'underline' } },
  },
})

export const CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS = buildBreakpointLayoutCss(CATALOG_ENTRY_LINKS_LAYOUT)
