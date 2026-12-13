import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRICS } from '@/constants/layout'
import { buildBreakpointLayoutCss, defineBreakpointLayout } from '@/utils/breakpointLayout'
import { CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS } from './catalogEntryLinksLayout'

/**
 * Шапка хаба `/travelsby` по брейкпоинту 768 px — единственный источник значений,
 * которые меняются между телефоном и широким экраном.
 *
 * Телефон: колонка — подпись, заголовок, описание целиком, ссылки на каталоги.
 * С 768 px шапка — один ряд: заголовок, описание в одну строку, «Подробнее» и
 * текстовые ссылки на каталоги (`CatalogEntryLinks variant="adaptive"`); полная
 * шапка отодвигала подборки и каталог на ~250 px. Ряд переносится: на колонке
 * уже ~960 px (окно меньше ~1400 px с панелью фильтров) ссылки уходят на вторую строку.
 *
 * React читает значения по живой ширине, первый кадр до гидратации —
 * `BELARUS_HUB_FIRST_FRAME_CSS`, который хаб выводит рядом с собой: правило
 * нужно одной странице, поэтому в общий critical CSS оно не идёт
 * (так же устроен `CatalogIntroShell`).
 */
const { spacing, typography } = DESIGN_TOKENS

const typeScale = ({ fontSize, lineHeight, letterSpacing }: (typeof typography.scale)[keyof typeof typography.scale]) =>
  ({ fontSize, lineHeight, letterSpacing })

export const BELARUS_HUB_LAYOUT = defineBreakpointLayout({
  scope: 'travelsbyHub',
  minWidth: METRICS.breakpoints.tablet,
  blocks: {
    hero: {
      narrow: {
        flexDirection: 'column',
        flexWrap: 'nowrap',
        alignItems: 'stretch',
        gap: spacing.xs,
        paddingTop: spacing.lg,
        paddingBottom: spacing.lg,
      },
      wide: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing.sm,
        paddingTop: spacing.sm,
        paddingBottom: spacing.sm,
      },
    },
    eyebrow: { narrow: { display: 'flex' }, wide: { display: 'none' } },
    title: { narrow: typeScale(typography.scale.display), wide: typeScale(typography.scale.h1) },
    // Свёрнутое описание: в ряду забирает свободное место и ужимается до 160 px —
    // с текстовыми ссылками на каталоги ряд помещается и на 1440 px с панелью фильтров.
    lead: {
      narrow: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
      wide: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
    },
    leadToggle: { narrow: { display: 'none' }, wide: { display: 'flex' } },
  },
})

export type BelarusHubLayoutKey = keyof typeof BELARUS_HUB_LAYOUT.blocks

export const belarusHubLayoutMarker = (key: BelarusHubLayoutKey) => `${BELARUS_HUB_LAYOUT.scope}-${key}`

/**
 * Обрезка описания до одной строки. Задана только здесь: React `numberOfLines`
 * не ставит, поэтому первый кадр и кадр после гидратации режут текст одним
 * правилом. Метку `lead` несёт только свёрнутое описание — развёрнутое её
 * снимает и показывается целиком.
 */
const LEAD_CLAMP_CSS =
  `@media (min-width:${BELARUS_HUB_LAYOUT.minWidth}px){` +
  `[data-bp-layout="${belarusHubLayoutMarker('lead')}"]` +
  '{white-space:nowrap !important;overflow:hidden !important;text-overflow:ellipsis !important}}'

/** Шапка, обрезка описания и ссылки на каталоги в режиме `adaptive` — всё, что хаб меняет по ширине. */
export const BELARUS_HUB_FIRST_FRAME_CSS = [
  buildBreakpointLayoutCss(BELARUS_HUB_LAYOUT),
  LEAD_CLAMP_CSS,
  CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS,
].join('\n')
