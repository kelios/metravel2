import { CATALOG_FILTER_PANEL } from '@/components/layout/catalogFilterPanelGeometry'
import { defineBreakpointLayout } from '@/utils/breakpointLayout'

/** Три карточки в ряд с кнопками «Играть» и «PDF» в одну строку. */
export const GAMES_CATALOG_CARDS_MAX_WIDTH = 1200

/**
 * /games: с ширины каталогов квестов и мест фильтры встают колонкой слева, и контейнер
 * хаба расширяется на эту колонку, а не отнимает её у карточек. Заголовок хаба есть в
 * статическом HTML, поэтому ширину контейнера на первом кадре даёт critical CSS из этого
 * же реестра (#2112), иначе после гидратации заголовок переехал бы влево.
 */
export const GAMES_CATALOG_LAYOUT = defineBreakpointLayout({
  scope: 'games-catalog',
  minWidth: CATALOG_FILTER_PANEL.embeddedMinWidth,
  blocks: {
    container: {
      narrow: { maxWidth: GAMES_CATALOG_CARDS_MAX_WIDTH },
      wide: { maxWidth: GAMES_CATALOG_CARDS_MAX_WIDTH + CATALOG_FILTER_PANEL.regularWidth + CATALOG_FILTER_PANEL.wideGap },
    },
  },
})
