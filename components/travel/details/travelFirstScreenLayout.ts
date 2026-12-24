import { METRICS } from '@/constants/layout'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { resolveTravelAuthorName } from '@/components/listTravel/travelListItemHelpers'
import type { Travel } from '@/types/types'
import type { SupportedLocale } from '@/i18n/config'
import { travelArticleWhen } from '@/utils/travelArticleWhen'
import { travelCountryLabel } from '@/utils/travelReferenceLabels'
import { formatDays } from '@/utils/pluralize'

/**
 * #2904: первый экран статьи на mobile web (< 768 px) — h1 и строка меты над
 * галереей, компактная подпись точки под фото (#3513: текст 15 px цветом текста,
 * счётчик мелким серым), дальше табы
 * (`docs/features/ux-audit-2026-11-mocks.md` §4). Desktop-порядок не меняется.
 *
 * Порядок держит CSS, а не JS-ветка: `useResponsive` отдаёт ширину 0 на SSR и
 * в кадре гидрации на ЛЮБОМ экране, поэтому `isMobile`-ветка на desktop
 * переставила бы блоки уже после первой отрисовки (CLS). DOM остаётся
 * desktop-порядка (hero → h1 → статья), а ниже брейкпоинта `order:-1` поднимает
 * h1 и мету в начало flex-колонки контента. Одна таблица стилей действует и на
 * router-SSR HTML, и на гидрированный React — геометрия совпадает до и после.
 *
 * Значения продублированы в SSG-шелле (`scripts/ssg-skeletons.js`: CommonJS на
 * этапе сборки не импортирует TS); паритет держит
 * `__tests__/components/travel/travelFirstScreenLayout.test.ts`.
 *
 * Desktop (≥ 768 px): DOM и визуальный порядок совпадают — галерея → подпись →
 * строка заголовка (h1 слева, «Хочу поехать» справа) → факты и действия →
 * статья. Строку держит обёртка `heading`; ширина кнопки зарезервирована, чтобы
 * ленивый слот не сдвигал перенос h1. Табы быстрых переходов при ≥ 1280 px
 * скрыты тем же медиазапросом, что открывает левый сайдбар с той же
 * навигацией, — CSS, а не `isMobile`, по той же причине (ширина 0 на SSR).
 */
export const TRAVEL_FIRST_SCREEN = {
  /** Последний mobile-пиксель: тот же порог, что `isMobile` (`width < tablet`). */
  mobileMaxWidth: `${METRICS.breakpoints.tablet - 0.02}px`,
  titleFontSizePx: 28,
  titleLineHeight: 1.25,
  /**
   * Typical title height the loading skeleton reserves. The h1 itself is never
   * line-clamped: `scripts/post-deploy-seo-check.js` rejects a clipped travel H1
   * (`travel.h1.hidden`, `overflow:hidden`), so a long title simply wraps.
   */
  titleReserveLines: 2,
  titleMarginTopPx: 12,
  titleMarginBottomPx: 4,
  metaFontSizePx: 14,
  metaLineHeightPx: 20,
  metaReservePx: DESIGN_TOKENS.touchTarget.minHeight,
  metaMarginBottomPx: 12,
  /**
   * Высота слота «Хочу поехать» до загрузки ленивой кнопки (touch target).
   * Над сводкой статьи только h1, мета и этот слот: бюджет высоты до ответа
   * (#4221) — `e2e/helpers/travelArticleAnswerBudget.ts`.
   */
  favoriteReservePx: 44,
  /** Первый desktop-пиксель: h1 и «Хочу поехать» встают в одну строку. */
  desktopMinWidth: `${METRICS.breakpoints.tablet}px`,
  /** С этой ширины открыт левый сайдбар (`shouldShowTravelDetailsDesktopSidebar`). */
  sidebarMinWidth: `${METRICS.breakpoints.desktop}px`,
  /**
   * Якоря в тексте статьи (#4339): заголовок после перехода по `#id` встаёт
   * на этот зазор ниже верха области чтения `travel-details-scroll`. Шапка сайта
   * стоит вне этой области. Динамическая панель чтения внутри статьи передаёт
   * свою измеренную глубину отдельной локальной CSS-переменной (#4448).
   */
  anchorGapPx: DESIGN_TOKENS.spacing.xs,
  /**
   * На телефоне вверху области чтения закреплена полоса быстрых переходов
   * (`quickJumpStickyMobile` в `TravelDetailsHeroStyles.ts`): отступы `xxs`
   * сверху и снизу, чип высотой `touchTarget` и граница 1 px. Без этой высоты
   * в отступе якоря заголовок уходит под полосу.
   */
  quickJumpsStickyPx: DESIGN_TOKENS.spacing.xxs * 2 + DESIGN_TOKENS.touchTarget.minHeight + 1,
  /** Резерв ширины кнопки «Хочу поехать» в строке заголовка. */
  favoriteReserveWidthPx: 176,
} as const

/** `dataSet`/атрибут-маркеры, на которые опирается таблица стилей. */
export const TRAVEL_FIRST_SCREEN_ATTR = 'data-travel-first-screen'
// The SSR fallback needs only the public DTO evidence for one clickable row,
// not the hydrated taxonomy dictionary or the deferred recommendation chunk.
export function hasKnownWebFactCategoryTarget(travel: Pick<Travel, 'travelAddress' | 'coordsMeTravel'>): boolean {
  const validId = (id: unknown) =>
    (typeof id === 'number' || typeof id === 'string') && /^[1-9]\d*$/.test(String(id))
  const named = new Set<string>()
  const addresses = Array.isArray(travel.travelAddress) ? travel.travelAddress : []
  for (const point of addresses) {
    if (!point || typeof point !== 'object') continue
    const category = point.categoryName
    const name = typeof category === 'string' ? category : category?.name
    if (typeof name !== 'string' || !name.trim()) continue
    if (category && typeof category === 'object' && validId(category.id)) return true
    if (point.id != null) named.add(String(point.id))
  }
  const positions = Array.isArray(travel.coordsMeTravel) ? travel.coordsMeTravel : []
  return positions.some((point) =>
    point?.id != null && named.has(String(point.id)) &&
    Array.isArray(point.categories) && point.categories.length === 1 && validId(point.categories[0])
  )
}

export const TRAVEL_SLIDER_CAPTION_ATTR = 'data-travel-slider-caption-part'
/** Ряд табов быстрых переходов: дублирует навигацию desktop-сайдбара. */
export const TRAVEL_QUICK_JUMPS_ATTR = 'data-travel-quick-jumps'
/** react-native-web пропускает `data-*` в DOM только через `dataSet`. */
export const TRAVEL_QUICK_JUMPS_WEB_PROPS = { dataSet: { travelQuickJumps: 'true' } } as const

const MOBILE_SANS_FONT =
  '-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",system-ui,sans-serif'

const F = TRAVEL_FIRST_SCREEN
const CAPTION = `[${TRAVEL_SLIDER_CAPTION_ATTR}`
const SCREEN = `[${TRAVEL_FIRST_SCREEN_ATTR}`
/**
 * Цели якорей в тексте статьи: заголовки с id и `span[id]` внутри заголовка —
 * пустой span у пунктов сводки «Коротко» и span вокруг текста, которым якорь
 * ставит редактор статьи (`articleEditorQuillHelpers.ts`). Отступ читает и
 * `restoreAnswerPosition` (`useTravelArticleAnswer.ts`), поэтому правило одно
 * для браузерного перехода по `#id` и для программной прокрутки.
 */
const DESCRIPTION = '[data-testid="travel-details-description"]'
const ANCHOR_TARGETS = `${DESCRIPTION} :is(h2,h3,h4)[id],${DESCRIPTION} :is(h2,h3,h4) span[id]`

export const TRAVEL_FIRST_SCREEN_STYLES = `
${SCREEN}="meta"]{display:none}
${SCREEN}="answer"]{flex:0 0 100%;min-width:0;overflow-wrap:anywhere}
${ANCHOR_TARGETS}{scroll-margin-top:max(${F.anchorGapPx}px,var(--article-reading-anchor-inset,0px))}
${SCREEN}="favorite"]{min-height:${F.favoriteReservePx}px;margin-bottom:12px}
@media(max-width:${F.mobileMaxWidth}){
${ANCHOR_TARGETS}{scroll-margin-top:max(${F.anchorGapPx + F.quickJumpsStickyPx}px,var(--article-reading-anchor-inset,0px))}
[data-testid="travel-details-scroll"]:has([data-travel-quick-jumps="true"]) [data-testid="article-reading-tools"]{--article-reading-tools-sticky-top:${F.quickJumpsStickyPx + 8}px}
[data-testid="travel-details-stale-content-banner"]{order:-2}
${SCREEN}="heading"]{order:-1}
[data-testid="travel-details-desktop-related-nav-reserve"]{display:none!important}
[${TRAVEL_FIRST_SCREEN_ATTR}="title"]{order:-1;margin:${F.titleMarginTopPx}px 0 ${F.titleMarginBottomPx}px!important}
[${TRAVEL_FIRST_SCREEN_ATTR}="meta"]{order:-1;display:block;height:${F.metaReservePx}px;margin:0 0 ${F.metaMarginBottomPx}px;font:400 ${F.metaFontSizePx}px/${F.metaReservePx}px ${MOBILE_SANS_FONT};color:var(--color-textMuted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
[data-travel-loading-heading] ${SCREEN}="meta"]{display:flex;align-items:center}
${SCREEN}="meta"] [data-travel-author-link]{display:inline-block;min-width:${DESIGN_TOKENS.touchTarget.minWidth}px;max-width:100%;overflow:hidden;text-overflow:ellipsis;vertical-align:top;outline-offset:-2px}
[${TRAVEL_QUICK_JUMPS_ATTR}="true"] [role="button"]{padding-inline:${DESIGN_TOKENS.spacing.xs}px;margin-inline-end:${DESIGN_TOKENS.spacing.xxs}px}
[${TRAVEL_QUICK_JUMPS_ATTR}="true"] [data-travel-quick-jump-icon]{display:none}
[data-travel-quick-jumps-placeholder]{min-height:${F.quickJumpsStickyPx}px;margin-top:0!important;margin-bottom:${DESIGN_TOKENS.spacing.sm}px!important;overflow:hidden}
[data-travel-quick-jumps-placeholder]>div{flex-wrap:nowrap!important}
${CAPTION}="root"]{padding:6px 4px 8px!important;gap:8px!important;align-items:baseline!important}
${CAPTION}="counter"]{flex-direction:row!important;align-items:baseline!important;gap:4px!important;padding-right:8px!important}
${CAPTION}="position"],${CAPTION}="total"]{font:400 13px/21px ${MOBILE_SANS_FONT}!important;font-style:normal!important;color:var(--color-textMuted)!important}
${CAPTION}="text"]{font:400 15px/21px ${MOBILE_SANS_FONT}!important;font-style:normal!important;color:var(--color-text)!important}
}
@media(min-width:${F.desktopMinWidth}){
[data-testid="travel-details-stale-content-banner"]{order:-2}
[data-testid="travel-details-hero"]{order:-1}
${SCREEN}="heading"]{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin:12px 0 4px}
${SCREEN}="heading"][data-travel-has-answer="true"]{flex-wrap:wrap}
${SCREEN}="title"]{flex:1 1 0;min-width:0;margin:0!important}
[data-testid="travel-details-quick-facts"]{margin-bottom:${DESIGN_TOKENS.spacing.md}px!important}
[data-travel-quick-facts-skeleton]{row-gap:0!important}
[data-travel-quick-facts-skeleton="category-target"] [data-travel-quick-facts-skeleton-meta]{min-height:${DESIGN_TOKENS.touchTarget.minHeight}px!important}
${SCREEN}="favorite"]{flex:0 0 auto;display:flex;justify-content:flex-end;min-width:${F.favoriteReserveWidthPx}px;margin:0}
}
@media(min-width:${F.sidebarMinWidth}){
[${TRAVEL_QUICK_JUMPS_ATTR}="true"]{display:none!important}
}
`

/**
 * Части строки меты: имя автора отдельно, чтобы экран мог сделать его ссылкой
 * на профиль (#3237), и остальное — «Октябрь 2019 · 1 день · Беларусь».
 */
export function buildTravelFirstScreenMetaParts(travel: Travel, locale: SupportedLocale = 'ru'): { author: string; details: string } {
  const author = String(resolveTravelAuthorName(travel, travel.userName) ?? '').trim()
  const when = travelArticleWhen(travel, locale).text
  const days = formatDays(travel.number_days != null ? Number(travel.number_days) : null)
  const details = [when, days, travelCountryLabel(travel.countryName, travel.countryCode, locale)]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' · ')
  return { author, details }
}

/** «Юля · Октябрь 2019 · 1 день · Беларусь»: пустые части пропускаются. */
export function buildTravelFirstScreenMeta(travel: Travel): string {
  const { author, details } = buildTravelFirstScreenMetaParts(travel)
  return [author, details].filter(Boolean).join(' · ')
}
