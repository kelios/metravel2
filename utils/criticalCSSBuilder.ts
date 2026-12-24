import { DESIGN_COLORS } from '@/constants/designSystem';
import {
  HEADER_HEIGHT_FALLBACK,
  HEADER_LAYOUT_BREAKPOINTS,
  HEADER_MEDIA_MAX_WIDTHS,
} from '@/components/layout/headerLayoutContract';
import { CATALOG_FILTER_PANEL } from '@/components/layout/catalogFilterPanelGeometry';
import { CATALOG_FILTER_PANEL_LAYOUT } from '@/components/layout/catalogFilterPanelLayout';
import { ABOUT_LAYOUT } from '@/components/about/aboutLayout';
import { BECOME_AUTHOR_LAYOUT } from '@/components/author/becomeAuthorLayout';
import { EMPTY_STATE_LAYOUT } from '@/components/ui/emptyStateLayout';
import { CHIP_LAYOUT } from '@/components/ui/chipLayout';
import { HEADING_LAYOUTS } from '@/components/ui/headingLayout';
import { CONTRIBUTION_BANNER_LAYOUTS, CONTRIBUTION_CONTAINER_LAYOUTS } from '@/components/common/contributionBannerLayout';
import { WEB_DESKTOP_FOOTER_LAYOUT, WEB_MOBILE_DOCK_LAYOUT, WEB_MOBILE_DOCK_LABEL_LAYOUT, WEB_MOBILE_DOCK_RESERVE_CSS, WEB_MOBILE_DOCK_SIDE_PADDING_CSS } from '@/components/layout/webMobileDockLayout';
import { APP_DOWNLOAD_LAYOUT } from '@/components/appDownload/appDownloadLayout';
import { MY_CREATED_TRIPS_LAYOUT } from '@/components/trips/myCreatedTripsLayout';
import {
  QUEST_FILTER_FRAME_LAYOUT,
  QUEST_FILTER_FRAME_WIDE_LAYOUT,
  QUEST_PAGE_COLUMNS_LAYOUT,
  QUEST_PUBLIC_NAV_LAYOUT,
} from '@/components/quests/questPageColumnsLayout';
import { ADVENT_TODAY_SLOT_CSS } from '@/utils/advent/adventTodaySlot';
import { ADVENT_SCREEN_LAYOUT } from '@/components/advent/adventScreenLayout';
import { GAMES_CATALOG_LAYOUT } from '@/components/games/gamesCatalogLayout';
import { buildBreakpointLayoutCss } from '@/utils/breakpointLayout';
import { getIconFontGuardCss } from '@/utils/iconFontShell';
import { QUEST_HEADER_PRESENTATION } from '@/components/layout/questHeaderPresentation';

/**
 * Build critical CSS string for the HTML shell.
 *
 * Extracted from app/+html.tsx so that Babel/Metro does not attempt to parse
 * CSS selector syntax (e.g. `*,*::before,*::after`) inside a JSX-adjacent
 * template literal, which causes SyntaxError in some Metro/Babel versions.
 */
export function buildCriticalCSS(): string {
  const TL = DESIGN_COLORS.criticalTextLight;
  const BL = DESIGN_COLORS.criticalBgLight;
  const BSL = DESIGN_COLORS.criticalBgSecondaryLight;
  const SL = DESIGN_COLORS.criticalSurfaceLight;
  const FL = DESIGN_COLORS.criticalFocusLight;
  const TD = DESIGN_COLORS.criticalTextDark;
  const BD = DESIGN_COLORS.criticalBgDark;
  const BSD = DESIGN_COLORS.criticalBgSecondaryDark;
  const SD = DESIGN_COLORS.criticalSurfaceDark;
  const FD = DESIGN_COLORS.criticalFocusDark;
  const BTL = DESIGN_COLORS.criticalBgTertiaryLight;

  return [
    '*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}',
    'html{scroll-behavior:smooth;height:100%;-webkit-text-size-adjust:100%;-moz-text-size-adjust:100%;text-size-adjust:100%;background-color:var(--color-background,' + BL + ')}',
    'body{',
    '  margin:0;',
    '  min-height:100vh;',
    '  min-height:-webkit-fill-available;',
    "  font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Oxygen-Sans,Ubuntu,Cantarell,'Helvetica Neue',sans-serif;",
    '  font-display:swap;',
    '  line-height:1.6;',
    '  -webkit-font-smoothing:antialiased;',
    '  -moz-osx-font-smoothing:grayscale;',
    '  text-rendering:optimizeSpeed;',
    '  color:var(--color-text,' + TL + ');',
    '  background:linear-gradient(180deg,var(--color-background,' + BL + ') 0%,var(--color-backgroundSecondary,' + BSL + ') 40%,var(--color-surface,' + SL + ') 100%);',
    '  padding-bottom:env(safe-area-inset-bottom);',
    '  overflow-y:auto;',
    '  overflow-x:hidden;',
    '}',
    'img,picture,video,canvas,svg{display:block;max-width:100%;height:auto}',
    'svg[viewBox="0 0 32 32"][width="100%"][height="100%"]{width:32px;height:32px;max-width:none;max-height:none;display:inline-block}',
    'img{width:100%;font-style:italic;vertical-align:middle}',
    'input,button,textarea,select{font:inherit;color:inherit}',
    'button{cursor:pointer;background:transparent;border:0}',
    'button:focus-visible,a:focus-visible{outline:2px solid var(--color-focus,' + FL + ');outline-offset:2px}',
    'a{color:inherit;text-decoration:none}',
    '[hidden]{display:none !important}',
    // #2170: иконка невидима и держит только свою клетку, пока не загружен её шрифт.
    getIconFontGuardCss(),
    'img[data-lcp]{min-height:300px;background:var(--color-backgroundSecondary,' + BSL + ');aspect-ratio:16/9}',
    'img[width][height]:not([data-lcp]){height:auto}',
    'img[fetchpriority="high"]{display:block}',
    // Native lazy loading already defers transfers. Independently skipping an
    // image's paint leaves a fill-only frame inside its visible card (#2705).
    '[data-testid="travel-details-hero"] [style*="height"]{contain:layout style paint;overflow:hidden}',
    '#root,#root>div,#root>div>div{min-height:100vh;width:100%}',
    '[data-testid="travel-details-page"]{min-height:100vh;contain:layout style}',
    '[data-testid="travel-details-hero"]{min-height:300px;contain:layout style paint;background:var(--color-backgroundSecondary,' + BSL + ')}',
    // Селектор прицелен в LCP-картинку, а НЕ во все `img` внутри hero. Широкий
    // вариант (`… hero img{max-width:720px}`) ловил каждый слой галереи: резкий
    // слой и blur-подложка обходят его инлайновым `max-width:none`, а blurhash
    // от expo-image своих стилей не задаёт — на desktop он зажимался в 720px,
    // прижимался к левому краю и вместо кадра оставлял пустую полосу справа.
    // Hero здесь рендерится только после гидрации (в статическом HTML его нет —
    // до неё виден `.ssg-travel-hero` со своими стилями), поэтому ограничивать
    // ширину до-гидрационно тут нечего.
    '[data-testid="travel-details-hero"] img[data-lcp]{aspect-ratio:16/9;width:100%;max-width:100%;object-fit:contain}',
    '[data-hero-data-placeholder="true"] img{width:100%;height:100%;max-width:none;aspect-ratio:auto;object-fit:cover}',
    `[data-header-slot=""]{height:var(--mt-header-slot-wide,${HEADER_HEIGHT_FALLBACK['wide-nobar']}px);flex-shrink:0}`,
    '[data-testid="main-header"]{min-height:56px;contain:layout style;position:sticky;top:0;z-index:2000;width:100%}',
    // RNW's atomic stylesheet can register after the static header is painted.
    // Until then the desktop inner row measured 98px instead of its final 64px,
    // moving the logo and language switcher by 17px. Pin the exact first-frame
    // row height; the mobile media rule below switches it to the final 56px.
    '[data-header-inner="true"]{height:64px !important}',
    // #1298: шапка есть в статическом HTML, а ширины окна до гидратации нет
    // (SSR-снимок даёт width=0). Раньше это рисовало мобильную строку, и после
    // гидратации она перекладывалась в desktop: логотип 44x44 -> 115x44,
    // переключатель языка 624 -> 1167 (замер прода 2026-08-06, CLS 0,0044).
    // Теперь `CustomHeader` всегда отдаёт desktop-геометрию строки, а узкие
    // экраны приводит к мобильному виду этот блок — до единого кадра React.
    // Значения обязаны совпадать с мобильной веткой `customHeaderStyles.ts`
    // (`inner` + `innerMobile`, `container.paddingBottom`, `logoCompact`) и
    // `LanguageSwitcher.anchorCompact`. `!important` обязателен: иначе правило
    // проигрывает атомарным классам RNW (та же грабля, что у min-height шелла).
    `@media (max-width:${HEADER_MEDIA_MAX_WIDTHS.compact}px){`,
    `  [data-header-slot=""]{height:var(--mt-header-slot-compact,${HEADER_HEIGHT_FALLBACK['compact-nobar']}px)}`,
    '  [data-testid="main-header"]{padding-bottom:6px !important}',
    '  [data-header-inner="true"]{height:56px !important;padding:6px !important}',
    '  [data-header-logo-wordmark="true"]{display:none !important}',
    '  [data-header-logo-image="true"]{width:26px !important;height:26px !important}',
    '  [data-header-slot="nav"]{display:none !important}',
    '  [data-header-slot="account"]{flex:1 1 0% !important;min-width:0 !important}',
    '  [data-header-lang-chevron="true"]{display:none !important}',
    '  [data-testid="header-language-switcher"]{min-width:54px !important;padding-left:8px !important;padding-right:8px !important}',
    // Quest details use the existing single screen row through tablet widths.
    '  [data-header-brand="quest-compact-hidden"]{padding-bottom:0 !important;min-height:0 !important}',
    '  [data-header-brand="quest-compact-hidden"] [data-header-inner="true"]{display:none !important}',
    '}',
    `@media (max-width:${HEADER_MEDIA_MAX_WIDTHS.mobile}px){`,
    '  [data-header-slot=""][data-map-header-slot="true"]{display:none !important;height:0 !important;min-height:0 !important}',
    `  [data-header-slot=""]{height:var(--mt-header-slot-mobile,${HEADER_HEIGHT_FALLBACK['mobile-nobar']}px)}`,
    // #2100: вложенный экран телефона — без бренд-строки (`shouldShowBrandRow`).
    // Статический HTML несёт строку desktop-геометрии; на телефоне её снимает этот
    // блок до первого кадра, а после гидратации React её не монтирует — сдвига нет.
    '  [data-header-brand="phone-hidden"]{padding-bottom:0 !important;min-height:0 !important}',
    '  [data-header-brand="phone-hidden"] [data-header-inner="true"]{display:none !important}',
    '}',
    // HeaderContextBar uses phone geometry only below 768 px. On wider bands
    // its 44px controls plus two borders need a 46px box from the first frame.
    // Keep these declarations non-route-specific; travel has an extra wide
    // suppression rule below because that route owns its desktop navigation.
    '[data-header-context-fallback="default"]{height:52px !important;min-height:52px !important}',
    `[data-header-context-fallback="quest"]{height:${QUEST_HEADER_PRESENTATION.screenRowHeight}px !important;min-height:${QUEST_HEADER_PRESENTATION.screenRowHeight}px !important}`,
    `@media (min-width:${HEADER_LAYOUT_BREAKPOINTS.mobileContext}px){`,
    '  [data-header-context-fallback="default"]{height:46px !important;min-height:46px !important}',
    '}',
    // #2099: до гидратации ширина неизвестна, статический HTML несёт десктопную
    // шапку экрана (h1 обязан быть в сыром HTML). На телефоне её прячет CSS; после
    // гидратации ScreenHeader там не рендерится вовсе, заголовок в строке «←».
    `@media (max-width:${HEADER_MEDIA_MAX_WIDTHS.mobile}px){`,
    '  [data-screen-header="desktop"]{display:none !important}',
    '}',
    // #2099: страницы со строкой «←» только на телефоне (/trips, коллекции,
    // /places, /roulette). До гидратации ширины нет, поэтому слот резервируется
    // 52px, а от 768px, где бар не рисуется, CSS его схлопывает до первого кадра.
    '[data-header-context-fallback="phone"]{height:52px !important;min-height:52px !important}',
    `@media (min-width:${HEADER_LAYOUT_BREAKPOINTS.mobileContext}px){`,
    '  [data-header-context-fallback="phone"]{display:none !important;height:0 !important;min-height:0 !important}',
    '}',
    // #1563: the static travel-detail snapshot cannot know the viewport width,
    // so CustomHeader initially reserves the 52px mobile context row. At
    // 768–1279 the lazy runtime bar is actually the desktop breadcrumb row:
    // 44px controls plus its two borders = 46px. Above 1280 travel details do
    // not render a context bar at all. Correct only the marked travel fallback
    // before first paint; other routes keep their own context-bar contract.
    // Keep every travel fallback height here rather than duplicating the mobile
    // value inline in React: one CSS owner prevents a transient 52px Suspense
    // frame at tablet widths. `!important` also protects against RNW atoms.
    '[data-header-context-fallback="travel"]{height:52px !important;min-height:52px !important}',
    `@media (min-width:${HEADER_LAYOUT_BREAKPOINTS.mobileContext}px) and (max-width:${HEADER_MEDIA_MAX_WIDTHS.compact}px){`,
    '  [data-header-context-fallback="travel"]{height:46px !important;min-height:46px !important}',
    '}',
    `@media (min-width:${HEADER_LAYOUT_BREAKPOINTS.compactRow}px){`,
    '  [data-header-context-fallback="travel"]{display:none !important;height:0 !important;min-height:0 !important}',
    '  [data-header-context-fallback="quest"]{display:none !important;height:0 !important;min-height:0 !important}',
    '}',
    '  [data-testid="places-desktop-clear-reserve"]{visibility:hidden!important}',
    // #1334: `/places` есть в статическом HTML, а ширины окна до гидратации нет
    // (SSR-снимок даёт width=0 -> desktop-раскладка). Раньше компактная панель
    // поиска появлялась только после гидратации и опускала ScrollView каталога
    // с y=64 на y=179 — CLS 0,537 в 5 прогонах из 5 на мобильном профиле.
    // Теперь до измерения ширины `PlacesScreen` рисует обе шапки, а выбор между
    // ними делает этот блок — до единого кадра React. Порог берётся из общей
    // геометрии каталога. `!important` обязателен:
    // иначе правило проигрывает атомарным классам RNW (та же грабля, что #1298).
    `@media (width < ${CATALOG_FILTER_PANEL.embeddedMinWidth}px){`,
    '  [data-testid="places-topbar"]{display:none !important}',
    // URL intent can commit before React measures the viewport. The same media
    // owner must keep its desktop action out of the compact first frame.
    '  [data-testid="places-desktop-clear-categories"]{display:none !important}',
    '  [data-testid="places-desktop-clear-reserve"]{display:none !important}',
    // The width-0 static snapshot still owns desktop RNW classes. Bring every
    // above-fold box to the compact geometry before first paint. Scope these
    // overrides to that snapshot: after hydration the compact sidebar is an
    // interactive disclosure and must be allowed to open with runtime styles.
    '  [data-testid="places-layout"][data-places-prehydration="true"]{flex-direction:column !important;margin-top:0 !important;min-height:calc(100vh - 179px) !important}',
    '  [data-places-prehydration="true"] [data-testid="places-sidebar"]{display:none !important}',
    '  [data-places-prehydration="true"] [data-testid="places-main"]{flex:0 1 auto !important;width:100% !important;gap:16px !important;padding:12px 24px 32px !important}',
    // Запас на две строки у широкого заголовка больше телефонного на 16 px (#4304).
    '  [data-places-prehydration="true"] [data-testid="places-results-heading"]{min-height:0 !important}',
    '  [data-places-prehydration="true"] [data-testid="places-results-title"]{font-size:17px !important;line-height:22px !important;min-height:44px !important;letter-spacing:-0.2px !important;font-weight:700 !important}',
    '  [data-places-prehydration="true"] [data-testid="places-sort-select"]{min-height:44px !important;padding-left:12px !important;padding-right:12px !important}',
    '}',
    '@media (width < 760px){',
    '  [data-places-prehydration="true"] [data-testid="places-cards-grid"]{flex-direction:column !important;flex-wrap:nowrap !important;gap:16px !important}',
    '  [data-places-prehydration="true"] [data-testid^="places-skeleton-card-"],[data-places-prehydration="true"] [data-testid^="places-card-slot-"]{width:100% !important;flex-grow:0 !important;flex-shrink:0 !important;flex-basis:auto !important;min-width:0 !important;max-width:none !important}',
    '}',
    '@media (760px <= width < 1100px){',
    '  [data-places-prehydration="true"] [data-testid^="places-skeleton-card-"],[data-places-prehydration="true"] [data-testid^="places-card-slot-"]{flex-basis:46% !important;min-width:260px !important;max-width:50% !important}',
    '}',
    `@media (min-width:${CATALOG_FILTER_PANEL.embeddedMinWidth}px){`,
    '  [data-testid="places-compact-bar"]{display:none !important}',
    '}',
    '[data-testid="home-hero"]{contain:layout style}',
    '[data-testid="home-trust-block"]{content-visibility:auto;contain-intrinsic-size:auto 220px}',
    '[data-testid="home-how-it-works"]{content-visibility:auto;contain-intrinsic-size:auto 420px}',
    '[data-testid="home-faq"]{content-visibility:auto;contain-intrinsic-size:auto 500px}',
    '[data-testid="home-favorites-history"]{content-visibility:auto;contain-intrinsic-size:auto 320px}',
    '[data-testid="home-hero-stack"]{min-height:400px;contain:layout style paint;display:flex;flex-direction:column !important;width:100%}',
    '@media (min-width:768px){[data-testid="home-hero-stack"]{flex-direction:row !important;align-items:center}}',
    '[data-testid="home-hero-image-slot"]{display:none}',
    '@media (min-width:768px){[data-testid="home-hero-image-slot"]{display:flex !important;justify-content:center;align-items:center;flex:1;min-width:320px}}',
    '@media (min-width:768px){[data-testid="home-hero-image-slot"] > *{width:320px;height:400px}}',
    '[data-testid="home-hero-stack"] img{width:320px;height:400px;aspect-ratio:4/5;object-fit:cover}',
    '[data-testid*="travel-gallery"] img{aspect-ratio:16/9;contain:layout style paint;object-fit:cover}',
    '[style*="minHeight"]{contain:layout style paint}',
    '[role="img"]:not([aria-label]){font-size:0}',
    '@media (prefers-reduced-motion: reduce){',
    '  html{scroll-behavior:auto}',
    '  *,*::before,*::after{animation-duration:0.01ms !important;animation-iteration-count:1 !important;transition-duration:0.01ms !important;scroll-behavior:auto !important}',
    '}',
    'html[data-theme="dark"]{color-scheme:dark;--color-text:' + TD + ';--color-background:' + BD + ';--color-backgroundSecondary:' + BSD + ';--color-surface:' + SD + ';--color-focus:' + FD + '}',
    'html[data-theme="light"]{color-scheme:light;--color-text:' + TL + ';--color-background:' + BL + ';--color-backgroundSecondary:' + BSL + ';--color-surface:' + SL + ';--color-focus:' + FL + '}',
    ':focus-visible{outline:2px solid var(--color-focus,' + FL + ');outline-offset:2px}',
    '::selection{background-color:rgba(0,102,204,0.3);color:inherit}',
    '@media (max-width:768px){',
    '  html{height:100%;height:-webkit-fill-available;font-size:100%}',
    '  body{min-height:100vh;min-height:-webkit-fill-available;padding-bottom:calc(env(safe-area-inset-bottom) + 80px)}',
    '  img[data-lcp]{min-height:240px;aspect-ratio:16/9;background:var(--color-backgroundTertiary,' + BTL + ')}',
    '  [data-testid="travel-details-hero"]{min-height:240px}',
    '  [data-card]{margin-bottom:16px;width:100%;max-width:100%;contain:layout style paint}',
    '  [data-card] img{height:200px;object-fit:cover;width:100%;aspect-ratio:16/9}',
    '}',
    '@media (min-width:769px){',
    '  body{font-size:16px}',
    '}',
    '@supports (padding-bottom: env(safe-area-inset-bottom)){',
    '  body{padding-bottom:env(safe-area-inset-bottom)}',
    '}',
    '[data-testid="footer-dock-row"],[data-testid="footer-desktop-bar"]{display:flex !important;flex-direction:row !important;flex-wrap:nowrap !important;align-items:center !important}',
    '[data-testid="footer-dock-row"]{justify-content:center !important}',
    '[data-testid="footer-desktop-bar"]{justify-content:space-between !important}',
    '[data-testid^="footer-item-"]{display:inline-flex !important;flex-direction:column !important;align-items:center !important;justify-content:center !important;flex:0 0 auto !important}',
    '.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
    '[data-testid="map-container"]{min-height:400px;contain:layout style;background:var(--color-backgroundSecondary,' + BSL + ')}',
    '[data-testid="map-container"],[data-testid="map-leaflet-wrapper"],.leaflet-container,.leaflet-control-container{contain:none !important}',
    '[data-testid="search-container"]{min-height:100vh;contain:layout style}',
    '[data-testid="travel-card"]{contain:layout style paint;will-change:auto}',
    // #4435: the description already contains a complete server HTML island.
    // Skipping its outer layout replaces the article's real height with an
    // intrinsic guess; early scrolling then expands tens of thousands of px
    // even though the island and its images have not changed. Keep real flow.
    // The separate offline reader keeps its existing client-only optimization.
    '[data-testid="travel-offline-reader"] [data-testid="travel-details-description"]{content-visibility:auto;contain-intrinsic-size:auto 400px}',
    // #3430: `travel-details-author` здесь не пропускается — на desktop это карточка
    // автора в сайдбаре первого экрана (y≈94); первый кадр клиента рисовал заглушку
    // 200 px вместо реальных ~100 и сдвигал пункты меню на 100 px (CLS 0,010 в 17/17).
    '[data-testid="travel-details-author-mobile"]{content-visibility:auto;contain-intrinsic-size:auto 200px}',
    // #1479: у `travel-details-quick-facts` здесь стоял
    // `content-visibility:auto;contain-intrinsic-size:auto 80px` — и это был
    // единственный источник CLS на travel-detail. Блок лежит НА ПЕРВОМ ЭКРАНЕ
    // (mobile 412x823: y=675), то есть пропускать его рендер нечего — экономии
    // нет по построению. Зато во время гидрации он дважды перещёлкивал между
    // 80px-заглушкой и реальными 156px, каждый раз двигая всё нижележащее на
    // 76px: ровно два сдвига по 0.005551 = CLS 0.0111 при бюджете 0.01.
    // A/B на живом проде (тот же URL/профиль, 3 итерации, отличие только в
    // этом правиле): с правилом 0.01110 и 2 сдвига в 3/3; без правила 0.00000
    // и 0 сдвигов в 3/3. Правило намеренно не заменено на точный
    // contain-intrinsic-size: реальная высота блока зависит от данных статьи
    // (156px скелет / 214px контент), любая константа снова разъедется.
    '[data-testid="map-skeleton"],[data-testid="search-skeleton"]{animation:pulse 1.5s ease-in-out infinite}',
    '@keyframes pulse{0%,100%{opacity:0.4}50%{opacity:0.7}}',
    // CSS-only skeleton shimmer for header and hero — visible before JS loads.
    // Once React hydrates it replaces these elements, so no CLS.
    '@keyframes crit-shimmer{0%{transform:translateX(-100%)}100%{transform:translateX(100%)}}',
    '[data-testid="main-header"]{background:var(--color-background,' + BL + ');border-bottom:1px solid var(--color-backgroundSecondary,' + BSL + ')}',
    '[data-testid="home-hero-stack"]{background:var(--color-background,' + BL + ')}',
    // #2112: /about до гидратации рисует узкую раскладку (width = 0); от 900 px
    // широкую даёт этот блок из того же реестра, что читает React
    // (`components/about/aboutLayout.ts`) — гидратация ничего не двигает.
    buildBreakpointLayoutCss(CATALOG_FILTER_PANEL_LAYOUT),
    buildBreakpointLayoutCss(ABOUT_LAYOUT),
    buildBreakpointLayoutCss(BECOME_AUTHOR_LAYOUT),
    // #2114: кнопки компактной заглушки — ряд от ширины планшета с первого кадра.
    buildBreakpointLayoutCss(EMPTY_STATE_LAYOUT),
    // #2157: иконка чипа «от планшета» видна с первого кадра — ширина чипа не меняется.
    buildBreakpointLayoutCss(CHIP_LAYOUT),
    // #2258: /app — карточки возможностей в две колонки от 900 px с первого кадра.
    buildBreakpointLayoutCss(APP_DOWNLOAD_LAYOUT),
    // #2253: /trips/my — панель фильтров слева и две колонки карточек от 1280 px
    // уже в статическом кадре; гидратация не перекладывает список.
    buildBreakpointLayoutCss(MY_CREATED_TRIPS_LAYOUT),
    buildBreakpointLayoutCss(QUEST_PAGE_COLUMNS_LAYOUT),
    buildBreakpointLayoutCss(QUEST_PUBLIC_NAV_LAYOUT),
    buildBreakpointLayoutCss(QUEST_FILTER_FRAME_LAYOUT),
    buildBreakpointLayoutCss(QUEST_FILTER_FRAME_WIDE_LAYOUT),
    // /advent: док-панель справа от дома с брейкпоинта шапки (768 px) уже в статическом кадре.
    buildBreakpointLayoutCss(ADVENT_SCREEN_LAYOUT),
    // /games: контейнер хаба шире на колонку фильтров с первого кадра.
    buildBreakpointLayoutCss(GAMES_CATALOG_LAYOUT),
    ADVENT_TODAY_SLOT_CSS,
    buildBreakpointLayoutCss(WEB_MOBILE_DOCK_LAYOUT),
    WEB_MOBILE_DOCK_RESERVE_CSS,
    buildBreakpointLayoutCss(WEB_DESKTOP_FOOTER_LAYOUT),
    buildBreakpointLayoutCss(WEB_MOBILE_DOCK_LABEL_LAYOUT),
    WEB_MOBILE_DOCK_SIDE_PADDING_CSS,
    '[data-testid="web-mobile-dock-shell"]{-webkit-user-select:none;-webkit-touch-callout:none}',
    '[data-testid="header-more-fallback"]{display:none !important}',
    `@media (max-width:${HEADER_MEDIA_MAX_WIDTHS.compact}px){[data-testid="header-more-fallback"]{display:flex !important}}`,
    '[data-header-slot="account"]:has([data-testid="mobile-menu-open"]) [data-testid="header-more-fallback"]{display:none !important}',
    // #2258: кегль `Heading` по ступеням ширины (по возрастанию — позднее правило
    // побеждает); статический HTML несёт узкую ступень, как телефон и native.
    ...HEADING_LAYOUTS.map(buildBreakpointLayoutCss),
    ...Object.values(CONTRIBUTION_BANNER_LAYOUTS).map(buildBreakpointLayoutCss),
    ...CONTRIBUTION_CONTAINER_LAYOUTS.map(buildBreakpointLayoutCss),
  ].join('\n');
}
