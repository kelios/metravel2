import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRICS } from '@/constants/layout'
import { buildBreakpointLayoutCss, defineBreakpointLayout } from '@/utils/breakpointLayout'

/**
 * Шапка хаба `/travelsby` по брейкпоинту 768 px: на телефоне заголовок стоит над
 * лентой управления, с 768 px — в одной строке с ней. Разметка одна, меняются
 * только направление и доля ленты.
 *
 * React читает значения по живой ширине, первый кадр до гидратации —
 * `BELARUS_HUB_FIRST_FRAME_CSS`, который хаб выводит рядом с собой: правило
 * нужно одной странице, поэтому в общий critical CSS оно не идёт
 * (так же устроен `CatalogIntroShell`).
 */
const { spacing } = DESIGN_TOKENS

export const BELARUS_HUB_LAYOUT = defineBreakpointLayout({
  scope: 'travelsbyHub',
  minWidth: METRICS.breakpoints.tablet,
  blocks: {
    row: {
      narrow: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.xs },
      wide: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    },
    controls: {
      narrow: { flexGrow: 0, flexBasis: 'auto' },
      wide: { flexGrow: 1, flexBasis: 0 },
    },
    // Ряд управления несёт отступ снизу; заголовок рядом получает такой же,
    // чтобы стоять по центру кнопок.
    title: {
      narrow: { paddingBottom: 0 },
      wide: { paddingBottom: spacing.sm },
    },
  },
})

export type BelarusHubLayoutKey = keyof typeof BELARUS_HUB_LAYOUT.blocks

export const belarusHubLayoutMarker = (key: BelarusHubLayoutKey) => `${BELARUS_HUB_LAYOUT.scope}-${key}`

export const BELARUS_HUB_FIRST_FRAME_CSS = buildBreakpointLayoutCss(BELARUS_HUB_LAYOUT)
