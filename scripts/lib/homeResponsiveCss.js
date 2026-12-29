// Canonical responsive-home CSS, generated into app/global.css before publication.
// Keep derived values in their shared pure owners; this module is build-time only.
const { buildHomeBookGeometryCSS } = require('../../components/home/homeBookGeometryCss')
const { homeWebScrollEndPadding } = require('../../components/home/homeScrollDockClip')
const { HOME_BOOK_GEOMETRY } = require('../../components/home/homeBookGeometry')
const { CARD_GEOMETRY: card } = require('../../components/listTravel/travelCatalogGeometry')
const { HOME_RAIL_DESKTOP_CARD_WIDTH } = require('../../components/home/homeRailGeometry')
const { QUEST_TILE_MEDIA_SIZE, QUEST_TILE_MEDIA_SIZE_COMPACT } = require('../../components/quests/questCoverTileGeometry')

const hero = '[data-home-responsive-hero="true"]';
const book = `${hero} [data-home-book-wrapper]`;
const left = `${hero} [data-home-book-left]`;
const media = `${hero} [data-home-book-media]`;
// The deferred Home wrapper already marks this slot through sectionGap('faq').
// Keep the eager Home asset byte-identical by owning its reserve in this CSS.
const faqSlot = '[data-home-runtime-layout] [style*="var(--home-gap-faq)"]';
const faq = '[data-testid="home-faq"]';
const faqPendingSlot = `${faqSlot}:not(:has(${faq}))`;
// #4283: «Игры в дорогу» после маршрутов на выходные. Рамка — в отложенном чанке выходных,
// секция — свой ленивый чанк. Пока секция читает каталог, рамка держит резерв; готовая
// секция (`data-home-games="ready"`) занимает свою высоту, пустой каталог (`"empty"`)
// снимает и резерв, и отступ — места под секцию нет. #4410: карточки — компактные строки «плитка +
// текст», на телефоне списком в один столбец, с 768 px — три колонки. Резерв — замер готовой
// секции с миниатюрами и указанием авторства: около 610 px на узком телефоне, 500 px от 420,
// 310–350 px при обложке над названием и 244 px на широком экране.
const gamesSlot = '[data-home-games-slot]';
const gamesRail = '[data-home-games-rail]';
const runtime = '[data-home-runtime-layout]';
const deferredContainer = `${runtime} [data-home-deferred-container]`;
const deferredSkeleton = `${runtime} [data-home-deferred-skeleton]`;
const inspirationHeading = `${runtime} [data-home-inspiration-heading]`;
const inspirationTitle = `${runtime} [data-home-inspiration-title]`;
const inspirationActions = `${runtime} [data-home-inspiration-actions]`;
const inspirationCta = `${runtime} [data-home-inspiration-cta]`;
const showcase = '[data-home-runtime-layout] [data-home-showcase]';
const showcaseFrame = `${runtime} [data-home-showcase-frame]`;
const showcaseBadge = `${runtime} [data-home-showcase-badge]`;
const showcaseSubtitle = `${runtime} [data-home-showcase-subtitle]`;
const railSkeleton = '[data-home-runtime-layout] [data-home-rail-skeleton]';
const railFrame = `${runtime} [data-home-rail-frame]`;
// The cover is square (its border and the card's cancel). Match the shared
// reserved metadata stack and the content's top border in travelListItemStyles.
const cardBody = card.contentPaddingTop + card.contentPaddingBottom + 1 +
  card.titleLines * card.titleLineHeight + card.metaLineHeight + 2 * card.contentGap +
  Math.max(card.metaMinHeight, card.metaLineHeight + card.metaPaddingTop + card.metaBadgePaddingTop);
const pendingWeekend = '[data-home-route-slot="weekends"]:has([data-home-deferred-skeleton])';
const pendingFeed = '[data-home-route-slot="feed"]:has([data-home-deferred-skeleton])';


// #3591: в сетке популярных маршрутов рамку фото задаёт ширина и инлайн aspectRatio 3:2
// (фиксированная height ряда давала 172×165 с полями), а длинная подсказка поиска
// получает многоточие. Правка живёт здесь, а не в JS-чанке главной: тот упирается в eager-бюджет.
function buildHomeResponsiveCss() {
  return `
[data-home-runtime-layout]{--home-gap-hero:28px;--home-gap-weekends:36px;--home-gap-sections:40px;--home-gap-faq:48px;--home-gap-final:24px;--home-height-faq:748px;--home-height-games:610px;--home-height-subscribe:435px;--home-scroll-end:${homeWebScrollEndPadding(96)}}
${faqSlot}{min-height:var(--home-height-faq)!important}
${faqPendingSlot}>*{display:none!important}
${faqPendingSlot}::before{content:"";display:block;width:calc(100% - 32px);max-width:680px;min-height:var(--home-height-faq);margin:0 auto;background:linear-gradient(var(--color-surfaceMuted) 0 0) center 48px/48% 28px no-repeat,repeating-linear-gradient(to bottom,var(--color-surfaceMuted) 0 64px,transparent 64px 80px) center 128px/100% calc(100% - 184px) no-repeat}
@media(max-width:374px){[data-home-runtime-layout]{--home-height-faq:800px}}
@media(min-width:480px){[data-home-runtime-layout]{--home-height-faq:922px}}
/* #5531: блок подписки. Высоты измерены; меньший резерв толкал последнюю секцию на 66–195px. */
@media(min-width:480px){[data-home-runtime-layout]{--home-height-subscribe:416px}}
@media(min-width:768px){[data-home-runtime-layout]{--home-height-subscribe:376px}}
@media(min-width:840px){[data-home-runtime-layout]{--home-height-subscribe:290px}}
@media(min-width:1024px){[data-home-runtime-layout]{--home-height-subscribe:306px}}
${hero}{padding-top:8px!important;padding-bottom:16px!important}
${hero} [data-home-hero-container]{padding:8px 16px!important;max-width:1920px!important}
${book}{position:relative!important;display:flex!important;flex-direction:column!important;gap:0!important;width:100%!important;max-width:none!important;height:auto!important;min-height:0!important;margin:0 auto!important;background-image:none!important;visibility:visible!important;overflow:visible!important}
${hero} [data-home-book-row],${hero} [data-home-book-right]{display:contents!important}
${left}{position:relative!important;box-sizing:border-box!important;display:flex!important;flex-direction:column!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:0!important;height:auto!important;padding:28px 20px!important;gap:0!important;background:var(--color-surfaceMuted,var(--color-surface))!important;border-radius:8px!important;overflow:visible!important}
${hero} [data-home-book-frame]{width:100%!important;height:auto!important;max-height:none!important;flex:0 0 auto!important;overflow:visible!important}
${hero} [data-home-book-content]{width:100%!important;min-width:0!important;flex-shrink:0!important}
${hero} [data-home-book-heading]{display:block!important}
${hero} [data-home-book-title]{font-family:system-ui,-apple-system,sans-serif!important;font-size:32px!important;line-height:1.25!important;color:var(--color-text)!important;white-space:normal!important}
${hero} [data-home-book-accent]{color:var(--color-brandText,var(--color-primary))!important}
${hero} [data-home-book-subtitle]{font-family:system-ui,-apple-system,sans-serif!important;font-size:16px!important;line-height:24px!important;max-width:100%!important;margin-top:12px!important;color:var(--color-textMuted,var(--color-text-muted))!important}
${hero} [data-home-book-controls]{width:100%!important;min-width:0!important;margin-top:16px!important;margin-bottom:0!important;gap:12px!important}
${hero} [data-home-book-search],${hero} [data-home-book-search] input,${hero} [data-home-book-search] [role="button"],${hero} [data-home-book-cta] [role="button"]{min-height:44px!important;flex-shrink:0!important}
${hero} [data-home-book-search] input{color:var(--color-text)!important;text-overflow:ellipsis}
${hero} [data-home-book-cta]{display:flex!important;flex-direction:column!important;width:100%!important;align-items:stretch!important}
${hero} [data-home-book-cta]>div{width:100%!important;min-height:44px!important}
${hero} [data-home-book-chapter],${hero} [data-home-book-notes],${hero} [data-home-book-tablet],${hero} [data-home-book-decoration],${hero} [data-home-book-slider-nav]{display:none!important}
${media}{position:relative!important;display:flex!important;grid-column:auto;grid-row:auto;box-sizing:border-box!important;top:auto!important;width:100%!important;max-width:none!important;height:auto!important;aspect-ratio:3/2!important;margin:32px 0 0!important;align-self:stretch!important;border-radius:24px!important;overflow:hidden!important}
${media} [data-book-slider]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-height:0!important;max-height:none!important;aspect-ratio:auto!important}
${media} [data-home-primary-slide]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important}
@media(max-width:1279.98px){
${media} [data-home-primary-overlay]{padding:40px 24px 20px!important}
${media} [data-home-primary-caption]{max-width:100%!important}
${media} [data-home-primary-title]{font-family:system-ui,-apple-system,sans-serif!important;font-size:20px!important;line-height:1.25!important}
${media} [data-home-primary-eyebrow]{font-family:system-ui,-apple-system,sans-serif!important}
${media} [data-home-primary-subtitle]{font-family:system-ui,-apple-system,sans-serif!important;font-size:13px!important;letter-spacing:.3px!important}
}
${hero} [data-home-responsive-mood-rail]{width:100%!important;margin-top:0!important}
${hero} [data-home-responsive-mood-rail]>div{margin-top:20px!important;border-top:1px solid var(--color-borderAccent)!important}
${hero} [data-home-responsive-mood-rail] [role="button"]{background:var(--color-surface)!important;border-color:var(--color-borderAccent)!important}
${hero} [data-home-responsive-mood-rail] [role="button"]>:last-child{font-family:system-ui,-apple-system,sans-serif!important;color:var(--color-text)!important}
${hero} [data-home-responsive-popular]{width:100%!important;margin-top:28px!important}
${hero} [data-home-popular-section]{margin-top:0!important}
${hero} [data-home-responsive-popular] [data-home-popular-grid]{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}
${hero} [data-home-responsive-popular] [data-home-popular-grid]>*{width:100%!important;max-width:100%!important;min-width:0!important}
${hero} [data-home-popular-content]{padding:10px!important}
${hero} [data-home-popular-title]{font:700 14px/18px system-ui,-apple-system,sans-serif!important;color:var(--color-text)!important}
${hero} [data-home-popular-subtitle]{font:400 12px/16px system-ui,-apple-system,sans-serif!important;color:var(--color-textMuted,var(--color-text-muted))!important}
${hero} [data-home-popular-see-all]{display:none!important}
${hero} [data-home-popular-card]>:first-child{height:auto!important}
@media(max-width:767.98px){
${hero} [data-home-responsive-popular] [data-home-popular-grid]{grid-template-columns:none!important;grid-auto-flow:column;grid-auto-columns:clamp(140px,44%,190px);overflow-x:auto;overscroll-behavior-inline:contain;scrollbar-width:thin;padding-bottom:4px}
${hero} [data-home-popular-grid] [data-home-popular-card]{touch-action:manipulation!important}
${hero} [data-home-popular-grid]:focus-within{scroll-snap-type:x mandatory}
${hero} [data-home-popular-grid] [data-home-popular-card]:focus-visible{scroll-snap-align:start}
${hero} [data-home-popular-see-all]{display:flex!important;min-height:44px!important}
}


/* #5480: only the generic fallback needs an estimate. Use the same column
   thresholds as homeShowcaseGrid. At 1280 the two rows, departure controls,
   heading, action and games measure 1762px, the single-row feeds 809px.
   Short results, empty games and retries take their own height immediately. */
${pendingWeekend}{--home-cell:calc(100vw - 66px);--home-route-reserve:calc(416px + 3 * (var(--home-cell) + ${cardBody}px) + var(--home-gap-weekends) + var(--home-height-games))}
${pendingFeed}{--home-route-reserve:calc(304px + clamp(240px,100vw - 118px,320px) + ${cardBody}px)}
@media(max-width:359.98px){${pendingWeekend}{--home-cell:calc(100vw - 50px)}}
@media(min-width:600px){
${pendingWeekend}{--home-cell:calc((100vw - 82px)/2);--home-route-reserve:calc(var(--home-frame,408px) + 2 * (var(--home-cell) + ${cardBody}px) + var(--home-gap-weekends) + var(--home-height-games))}
}
@media(min-width:768px){
${pendingWeekend}{--home-cell:calc((100vw - 146px)/2);--home-frame:498px}
${pendingFeed}{--home-route-reserve:${386 + HOME_RAIL_DESKTOP_CARD_WIDTH + cardBody}px}
}
@media(min-width:1024px){
${pendingWeekend}{--home-cell:calc((min(1136px,100vw - 146px) - 32px)/3);--home-frame:514px}
${pendingFeed}{--home-route-reserve:${402 + HOME_RAIL_DESKTOP_CARD_WIDTH + cardBody}px}
}
/* Only an actual measured SSR slot during its selective-hydration fallback. */
${runtime} [style*="--home-ssr-measured-height"]:has([data-home-ssr-fallback]){min-height:var(--home-ssr-measured-height)!important}
/* ResponsiveContainer tokens and HomeInspirationSection styles before hydration. */
@media(max-width:359.98px){${deferredContainer},${deferredSkeleton}{box-sizing:border-box!important;padding-inline:8px!important;padding-block:4px!important}}
@media(min-width:360px) and (max-width:767.98px){${deferredContainer},${deferredSkeleton}{box-sizing:border-box!important;padding-inline:16px!important;padding-block:8px!important}}
@media(max-width:767.98px){
${showcaseFrame}{padding-inline:16px!important;padding-block:24px 16px!important}
${showcaseBadge}{display:none!important}
${showcaseFrame} [data-home-inspiration-heading]{padding-block:8px 16px!important;gap:8px!important;margin-bottom:20px!important}
${showcaseFrame} [data-home-inspiration-title]{gap:6px!important}
${showcaseFrame} [data-home-inspiration-title]>*{font-size:28px!important;line-height:34px!important;letter-spacing:-.7px!important}
${showcaseSubtitle}{font-size:15px!important;line-height:23px!important}
${showcaseFrame} [data-home-inspiration-actions]{margin-top:14px!important}
${showcaseFrame} [data-home-inspiration-cta]{width:100%!important;max-width:320px!important;padding-inline:20px!important;padding-block:13px!important}
}
${showcase}{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;justify-content:center!important;align-items:stretch!important;gap:12px!important}
${showcase}>*{flex:0 0 100%!important}
${railSkeleton}{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:16px!important;padding:4px 2px!important;overflow:hidden!important}
${railSkeleton}>*{flex:0 0 ${HOME_RAIL_DESKTOP_CARD_WIDTH}px!important;min-width:0!important}
@media(max-width:599.98px){${showcase}>*:nth-child(n+4){display:none!important}}
@media(max-width:767.98px){
[data-home-route-slot] [data-home-deferred-skeleton]>div>:last-child{flex-direction:row!important;flex-wrap:nowrap!important}
${railFrame}{padding-inline:20px!important;padding-block:28px 24px!important}
${railFrame} [data-home-inspiration-heading]{padding-block:8px 16px!important;gap:8px!important;margin-bottom:20px!important}
${railFrame} [data-home-inspiration-title]>*{font-size:28px!important;line-height:34px!important;letter-spacing:-.7px!important}
${railFrame} [data-home-inspiration-actions]{margin-top:14px!important}
${railSkeleton}{gap:12px!important;padding-inline:0!important}
${railSkeleton}>*{flex-basis:clamp(240px,100% - 44px,320px)!important}
}
@media(min-width:600px) and (max-width:1023.98px){
${showcase}{gap:16px!important}
${showcase}>*{flex-basis:calc((100% - 16px)/2)!important}
${showcase}>*:nth-child(n+5),${showcase}>*:nth-child(3):last-child{display:none!important}
}
@media(min-width:768px){
${deferredContainer},${deferredSkeleton}{box-sizing:border-box!important;max-width:1280px!important;padding-inline:32px!important;padding-block:24px!important}
${deferredSkeleton}>div>:last-child{flex-direction:row!important}
${inspirationHeading}{padding-block:12px 0!important;gap:14px!important;margin-bottom:32px!important}
${inspirationTitle}{gap:10px!important}
${inspirationTitle}>*{font-size:40px!important;line-height:48px!important;letter-spacing:-1.2px!important}
${inspirationActions}{margin-top:20px!important}
${inspirationCta}{width:auto!important;max-width:none!important;padding-inline:28px!important;padding-block:16px!important}
${railFrame}{padding-inline:40px!important;padding-block:44px 36px!important}
}
@media(min-width:1024px){
${deferredContainer},${deferredSkeleton}{padding-inline:40px!important;padding-block:32px!important}
${showcase}{gap:16px!important}
${showcase}>*{flex-basis:calc((100% - 32px)/3)!important}
${showcase}:not(:has(>:nth-child(6)))>*:nth-child(n+4){display:none!important}
}

@media(min-width:1920px){${deferredContainer},${deferredSkeleton}{max-width:1536px!important}}

${gamesSlot}{margin-top:var(--home-gap-weekends)!important;min-height:var(--home-height-games)}
${gamesSlot}:has([data-home-games]){min-height:0!important}
${gamesSlot}:has([data-home-games="empty"]){margin-top:0!important}
${gamesRail}{display:grid!important;grid-template-columns:minmax(0,1fr);gap:12px!important}
${gamesRail}>*{min-width:0!important}
@media(max-width:419.98px){
${gamesRail}>*>a:not(:only-child)>:last-child{flex-basis:100%!important}
${gamesRail}>*>a+*{position:absolute!important;right:4px;top:18px}
}
@media(min-width:420px) and (max-width:767.98px){[data-home-runtime-layout]{--home-height-games:500px}}
@media(min-width:768px) and (max-width:1279.98px){
[data-home-runtime-layout]{--home-height-games:330px}
${gamesRail}>*>a{align-content:flex-start!important}
${gamesRail}>*>a>:last-child{flex-basis:100%!important}
${gamesRail}>*>a+*{position:absolute!important;right:4px;top:18px}
}
[data-home-quest-promo]{padding:12px 0!important}
[data-home-quest-container]{padding:16px!important;max-width:1200px!important}
[data-home-quest-header]{gap:6px!important;margin-bottom:20px!important}
[data-home-quest-title]{font-size:24px!important}
[data-home-quest-subtitle]{font-size:14px!important}
[data-home-quest-grid]{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:16px!important}
[data-home-quest-grid]>*{width:100%!important;min-width:0!important}
[data-home-quest-grid]>*:nth-child(n+5){display:none!important}
[data-home-quest-promo] [data-quest-card-media]{width:${QUEST_TILE_MEDIA_SIZE}px!important;height:${QUEST_TILE_MEDIA_SIZE}px!important}
[data-home-quest-promo] [data-quest-card-arrow],[data-home-quest-scenario-cta]{display:none!important}
[data-home-quest-scenario]{gap:12px!important;margin-top:16px!important;padding:12px 14px!important}
@media(max-width:479.98px){[data-home-quest-promo] [data-quest-card-media]{width:${QUEST_TILE_MEDIA_SIZE_COMPACT}px!important;height:${QUEST_TILE_MEDIA_SIZE_COMPACT}px!important}}
@media(max-width:374px){${hero} [data-home-book-title]{font-size:28px!important;line-height:34px!important}}
@media(min-width:768px){[data-home-runtime-layout]{--home-gap-hero:48px;--home-gap-weekends:64px;--home-gap-sections:72px;--home-gap-faq:80px;--home-gap-final:40px;--home-scroll-end:${homeWebScrollEndPadding(120)}}
${gamesRail}{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
[data-home-quest-promo]{padding:24px 0!important}
[data-home-quest-container]{padding:32px 48px!important}
[data-home-quest-header]{gap:10px!important;margin-bottom:32px!important}
[data-home-quest-title]{font-size:34px!important}
[data-home-quest-subtitle]{font-size:16px!important}
[data-home-quest-grid]{grid-template-columns:repeat(2,minmax(0,1fr))!important}
[data-home-quest-grid]>*:nth-child(n+5){display:flex!important}
[data-home-quest-promo] [data-quest-card-arrow],[data-home-quest-scenario-cta]{display:flex!important}
[data-home-quest-scenario]{gap:16px!important;margin-top:24px!important;padding:16px 20px!important}}
@media(min-width:768px) and (max-width:769.98px){
${hero} [data-home-popular-see-all]{display:flex!important}
${hero} [data-home-responsive-popular] [data-home-popular-grid]{grid-template-columns:repeat(3,minmax(0,1fr))!important}
${hero} [data-home-popular-grid]>*:nth-child(n+4){display:none!important}
}
@media(min-width:770px) and (max-width:1279.98px){
${hero} [data-home-hero-container]{padding:24px!important}
${book}{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:32px!important;row-gap:0!important}
${left}{grid-column:1!important;grid-row:1!important;justify-content:center!important;padding:0!important;background:transparent!important}
${media}{grid-column:2!important;grid-row:1!important;align-self:center!important;margin-top:0!important;border-radius:20px!important}
${hero} [data-home-book-tablet]{display:flex!important}
${hero} [data-home-responsive-mood-rail]{grid-column:1/-1!important;grid-row:2!important}
${media} [data-home-primary-overlay]{padding:40px 20px 18px!important}
${media} [data-home-primary-title]{font-family:Baskerville,Georgia,serif!important;font-size:22px!important}
${media} [data-home-primary-subtitle]{font-family:Baskerville,Georgia,serif!important}
${media} [data-home-primary-eyebrow]{font-family:Baskerville,Georgia,serif!important}
${hero} [data-home-responsive-popular]{display:none!important}
}
@media(min-width:1280px){
[data-home-runtime-layout]{--home-height-games:244px}
${hero}{padding-top:20px!important;padding-bottom:24px!important}
${hero} [data-home-hero-container]{padding:32px 40px!important;max-width:none!important}
${book}{display:grid!important;gap:0!important;background-image:var(--image-homeHeroBook)!important;background-size:100% 100%!important;background-repeat:no-repeat!important;border-radius:0!important;overflow:hidden!important}
${left}{grid-column:1!important;grid-row:1!important;align-self:stretch!important;height:100%!important;max-height:100%!important;background:transparent!important;border-radius:0!important;overflow:hidden!important}
${hero} [data-home-book-frame]{height:100%!important;max-height:100%!important;flex:1 1 auto!important;overflow-y:auto!important;overflow-x:hidden!important}
${hero} [data-home-book-title]{font-family:Baskerville,Georgia,serif!important;white-space:pre-wrap!important;color:var(--color-bookPageText)!important}
${hero} [data-home-book-accent]{color:var(--color-bookPageAccent)!important}
${hero} [data-home-book-subtitle]{font-family:Baskerville,Georgia,serif!important;max-width:88%!important;margin-top:10px!important;color:var(--color-bookPageTextMuted)!important}
${hero} [data-home-book-search] input{color:var(--color-bookPageText)!important}
${hero} [data-home-book-chapter],${hero} [data-home-book-notes]{display:flex!important}
${hero} [data-home-book-chapter]>:first-child{font-size:12px!important;white-space:normal!important}
${hero} [data-home-book-notes]>div{margin-top:14px!important;margin-bottom:0!important;max-width:100%!important}
${hero} [data-home-book-note-text]{font-size:13px!important;line-height:16px!important}
${hero} [data-home-book-note-meta]{display:none!important}
${hero} [data-home-book-page-number]{display:block!important;position:absolute!important;bottom:calc(var(--home-book-height) * ${HOME_BOOK_GEOMETRY.pageNumberBottomShare})!important}
${hero} [data-home-book-page-number="left"]{left:calc(var(--home-book-width) * ${HOME_BOOK_GEOMETRY.leftPageStartShare})!important}
${hero} [data-home-book-page-number="right"]{right:calc(var(--home-book-width) * ${HOME_BOOK_GEOMETRY.rightPageEndShare})!important}
${hero} [data-home-book-controls]{margin-top:12px!important;margin-bottom:0!important;gap:10px!important}
${media}{grid-column:2!important;grid-row:1!important;align-self:start!important;border-radius:12px!important;aspect-ratio:3/2!important;height:auto!important;margin-top:0!important;margin-bottom:0!important}
${hero} [data-home-book-slider-nav]{display:flex!important}
${hero} [data-home-responsive-mood-rail],${hero} [data-home-responsive-popular],${hero} [data-home-book-tablet]{display:none!important}
}
@media(min-width:1280px) and (min-height:1000px){${hero} [data-home-book-note-meta]{display:block!important}}
${buildHomeBookGeometryCSS({ book, page: left, title: `${hero} [data-home-book-title]`, subtitle: `${hero} [data-home-book-subtitle]`, week: media }, { important: true })}
`
}

module.exports = { buildHomeResponsiveCss }
