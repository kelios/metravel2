import { BUTTON_GROUP_ITEM_BREAKPOINTS } from '@/components/ui/buttonGroupLayout'
import { METRICS } from '@/constants/layout'
import { defineBreakpointLayout } from '@/utils/breakpointLayout'

/**
 * Ряд кнопок заглушки по ширине (#2114, механизм #2112): `compact` целиком и группа из двух и
 * более кнопок в `full` (#5313). Ряд на любой ширине:
 * на телефоне две и более кнопок делят строку поровну (до 360 px), каждая не уже самого
 * длинного слова подписи, на ширине планшета и больше — стоят по ширине подписи. Столбик во всю ширину снят: три кнопки по 44 px
 * одна под другой занимали больше места, чем сама заглушка. Компактная заглушка часто
 * монтируется ПОСЛЕ ответа данных, а `useResponsive` даёт новому потребителю кадр «до
 * гидратации»: React рисует узкий вариант, широкий первому кадру даёт critical CSS из
 * этого же реестра — первый кадр совпадает с финальным на любой ширине.
 */
export const EMPTY_STATE_LAYOUT = defineBreakpointLayout({
  scope: 'emptyState',
  minWidth: METRICS.breakpoints.tablet,
  blocks: {
    compactActions: {
      narrow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'stretch',
        justifyContent: 'center',
        alignSelf: 'center',
        width: '100%',
        maxWidth: 360,
        gap: 8,
      },
      wide: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'auto',
        width: 'auto',
        maxWidth: '100%',
        gap: 12,
      },
    },
    // Кнопка в группе из двух и более — как в `ui/ButtonGroup`: узко кнопки делят ряд
    // поровну, но не уже самого длинного слова подписи, с полями группы (пол, нижнюю
    // границу и поля уточняет `EmptyState` через `buttonGroupItemStyle`); широко — по
    // ширине подписи с обычными полями `sm`. Поля названы в обоих вариантах: до
    // гидратации desktop получает узкий inline-стиль, и вернуть ему 12 может только
    // critical CSS. Одиночная кнопка этот блок не получает и остаётся по ширине подписи.
    compactActionItem: BUTTON_GROUP_ITEM_BREAKPOINTS,
  },
})
