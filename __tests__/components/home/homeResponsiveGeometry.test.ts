import { buildHomeBookGeometryCSS } from '@/components/home/homeBookGeometryCss';
import { HOME_BOOK_GEOMETRY } from '@/components/home/homeBookGeometry';
import fs from 'node:fs';
import path from 'node:path';

const { buildHomeResponsiveCss } = require('@/scripts/lib/homeResponsiveCss');
const { START_MARKER, END_MARKER, renderHomeResponsiveCssRegion } = require('@/scripts/generate-home-responsive-css');
const HOME_RESPONSIVE_WEB_CSS = buildHomeResponsiveCss();

it('uses the same parameterized geometry for the old shell and the visible responsive document', () => {
  const { buildHomeBookSkeletonGeometryCSS } = require('@/scripts/ssg-home-book-css');
  expect(buildHomeBookSkeletonGeometryCSS()).toBe(buildHomeBookGeometryCSS());
  const selectors = { book: '[data-book]', page: '[data-page]', title: '[data-title]', subtitle: '[data-sub]', week: '[data-week]' };
  const css = buildHomeBookGeometryCSS(selectors, { important: true });
  expect(css).not.toContain('.ssg-home-');
  expect(css).toContain(`calc(100vh - ${HOME_BOOK_GEOMETRY.viewportReserve}px)`);
  expect(css).toContain(`calc(100vw - ${HOME_BOOK_GEOMETRY.horizontalReserve}px)`);
  expect(css).toContain(`height:var(--home-book-height)!important`);
  expect(css).toContain('max(24px,min(');
  expect(css).toContain('max(16px,min(');
  for (const cap of [1200, 1360, 1520]) expect(css).toContain(`),${cap}px)!important`);
});

it('reserves the complete left-page scroll and real promo/media geometry before JavaScript', () => {
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('overflow-y:auto!important');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('aspect-ratio:3/2!important');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('[data-home-quest-grid]>*:nth-child(n+5){display:none!important}');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('@media(min-width:768px)');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('@media(min-width:770px) and (max-width:1279.98px)');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('--home-scroll-end:calc(max(');
  // Кнопки «Открыть маршрут» на фото нет ни на одной ширине: ссылка — весь слайд.
  expect(HOME_RESPONSIVE_WEB_CSS).not.toContain('data-home-primary-action');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('grid-column:1/-1!important;grid-row:2!important');
});

it('moves the PDF above the title only in cards with a second action on narrow phones', () => {
  const phone = HOME_RESPONSIVE_WEB_CSS.split('@media(max-width:419.98px){')[1]?.split('\n}')[0];
  expect(phone).toContain('[data-home-games-rail]>*>a:not(:only-child)>:last-child{flex-basis:100%!important}');
  expect(phone).toContain('[data-home-games-rail]>*>a+*{position:absolute!important');
});

it('keeps the PDF next to the thumbnail and gives the title a full row in narrow three-column cards', () => {
  const tablet = HOME_RESPONSIVE_WEB_CSS.split('@media(min-width:768px) and (max-width:1279.98px){')[1]?.split('\n}')[0];
  expect(tablet).toContain('[data-home-runtime-layout]{--home-height-games:330px}');
  expect(HOME_RESPONSIVE_WEB_CSS).not.toMatch(/@media\(min-width:768px\)\{\[data-home-runtime-layout\]\{[^}]*--home-height-games:/);
  expect(tablet).toContain('[data-home-games-rail]>*>a>:last-child{flex-basis:100%!important}');
  expect(tablet).toContain('[data-home-games-rail]>*>a+*{position:absolute!important');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('[data-home-games-slot]:has([data-home-games]){min-height:0!important}');
});

it('ships exactly the canonical generated region in the root stylesheet', () => {
  const stylesheet = fs.readFileSync(path.resolve(__dirname, '../../../app/global.css'), 'utf8');
  expect(stylesheet.split(START_MARKER)).toHaveLength(2);
  expect(stylesheet.split(END_MARKER)).toHaveLength(2);
  expect(renderHomeResponsiveCssRegion(stylesheet)).toBe(stylesheet);
  expect(stylesheet.slice(stylesheet.indexOf(START_MARKER) + START_MARKER.length, stylesheet.indexOf(END_MARKER)).trim())
    .toBe(HOME_RESPONSIVE_WEB_CSS.trim());
});

it('repairs only its generated region and rejects ambiguous or reordered ownership', () => {
  const prefix = 'html{color:var(--color-text)}\n\n';
  const canonical = renderHomeResponsiveCssRegion(prefix);
  expect(canonical.startsWith(prefix)).toBe(true);
  expect(renderHomeResponsiveCssRegion(canonical)).toBe(canonical);
  expect(renderHomeResponsiveCssRegion(`${prefix}${START_MARKER}\nstale\n${END_MARKER}\n`)).toBe(canonical);
  expect(() => renderHomeResponsiveCssRegion(`${prefix}${START_MARKER}`)).toThrow('markers');
  expect(() => renderHomeResponsiveCssRegion(`${canonical}body{margin:0}`)).toThrow('last');
  expect(() => renderHomeResponsiveCssRegion(canonical + canonical)).toThrow('markers');
});

it('keeps caption background and text colors under the common photo token at every breakpoint', () => {
  expect(HOME_RESPONSIVE_WEB_CSS).not.toMatch(/\[data-home-primary-overlay\]\{[^}]*background-/);
  expect(HOME_RESPONSIVE_WEB_CSS).not.toMatch(/\[data-home-primary-subtitle\]\{[^}]*color:/);
});


it('reserves the lazy FAQ on web without clipping the loaded answers', () => {
  const slot = '[data-home-runtime-layout] [style*="var(--home-gap-faq)"]';
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('--home-height-faq:748px');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('--home-height-faq:922px');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${slot}{min-height:var(--home-height-faq)!important}`);
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${slot}:not(:has([data-testid="home-faq"]))>*{display:none!important}`);
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${slot}:not(:has([data-testid="home-faq"]))::before`);
});

it('reserves the measured height of the subscription block (#5531)', () => {
  const home = fs.readFileSync(path.resolve(__dirname, '../../../components/home/Home.tsx'), 'utf8');
  expect(home).toContain('minHeight="var(--home-height-subscribe)"');
  const heights = [...HOME_RESPONSIVE_WEB_CSS.matchAll(/--home-height-subscribe:(\d+)px/g)].map(match => Number(match[1]));
  expect(heights).toEqual([435, 416, 376, 290, 306]);
});

it('keeps every mobile popular route in one scrollable row with its existing catalogue action', () => {
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('grid-auto-flow:column;grid-auto-columns:clamp(140px,44%,190px);overflow-x:auto');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('[data-home-popular-grid] [data-home-popular-card]{touch-action:manipulation!important}');
  const mobileShelfCss = HOME_RESPONSIVE_WEB_CSS.match(/@media\(max-width:767\.98px\)\{([\s\S]*?)\n\}/)?.[1];
  expect(mobileShelfCss).toContain('[data-home-popular-grid]:focus-within{scroll-snap-type:x mandatory}');
  expect(mobileShelfCss).toContain('[data-home-popular-grid] [data-home-popular-card]:focus-visible{scroll-snap-align:start}');
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('[data-home-popular-see-all]{display:flex!important;min-height:44px!important}');
});

it('sets showcase and loading-rail geometry before the viewport hook hydrates', () => {
  const showcase = '[data-home-runtime-layout] [data-home-showcase]'
  const rail = '[data-home-runtime-layout] [data-home-rail-skeleton]'
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${showcase}>*:nth-child(n+4){display:none!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${showcase}>*{flex-basis:calc((100% - 16px)/2)!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${showcase}>*{flex-basis:calc((100% - 32px)/3)!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${showcase}:not(:has(>:nth-child(6)))>*:nth-child(n+4){display:none!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${rail}>*{flex-basis:clamp(240px,100% - 44px,320px)!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${rail}{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;gap:16px!important;padding:4px 2px!important;overflow:hidden!important}`)
  const { HOME_RAIL_DESKTOP_CARD_WIDTH } = require('@/components/home/homeRailGeometry')
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${rail}>*{flex:0 0 ${HOME_RAIL_DESKTOP_CARD_WIDTH}px!important;min-width:0!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${rail}{gap:12px!important;padding-inline:0!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).not.toContain('data-home-rail-mobile-only')
  expect(HOME_RESPONSIVE_WEB_CSS).not.toContain(`${rail}>*:first-child,${rail}>*:last-child{grid-column:span 2}`)
})

it('sets deferred desktop containers, placeholder row and heading/CTA geometry from CSS', () => {
  const within = (name: string) => `[data-home-runtime-layout] [data-home-${name}]`
  const container = within('deferred-container')
  const skeleton = within('deferred-skeleton')
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${container},${skeleton}{box-sizing:border-box!important;max-width:1280px!important;padding-inline:32px!important;padding-block:24px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${skeleton}>div>:last-child{flex-direction:row!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${container},${skeleton}{padding-inline:40px!important;padding-block:32px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${within('inspiration-heading')}{padding-block:12px 0!important;gap:14px!important;margin-bottom:32px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${within('inspiration-cta')}{width:auto!important;max-width:none!important;padding-inline:28px!important;padding-block:16px!important}`)
})


it('matches mobile deferred tokens and weekend frame/header/CTA before viewport hydration', () => {
  const within = (name: string) => `[data-home-runtime-layout] [data-home-${name}]`
  const container = within('deferred-container')
  const skeleton = within('deferred-skeleton')
  const frame = within('showcase-frame')
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`@media(max-width:359.98px){${container},${skeleton}{box-sizing:border-box!important;padding-inline:8px!important;padding-block:4px!important}}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`@media(min-width:360px) and (max-width:767.98px){${container},${skeleton}{box-sizing:border-box!important;padding-inline:16px!important;padding-block:8px!important}}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${frame}{padding-inline:16px!important;padding-block:24px 16px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${within('showcase-badge')}{display:none!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${frame} [data-home-inspiration-heading]{padding-block:8px 16px!important;gap:8px!important;margin-bottom:20px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${within('showcase-subtitle')}{font-size:15px!important;line-height:23px!important}`)
  expect(HOME_RESPONSIVE_WEB_CSS).toContain(`${frame} [data-home-inspiration-cta]{width:100%!important;max-width:320px!important;padding-inline:20px!important;padding-block:13px!important}`)
})

it('estimates the route slots only for their generic fallback (#5480)', () => {
  const rules = HOME_RESPONSIVE_WEB_CSS.split('\n').filter((line: string) => line.includes('--home-route-reserve:'))
  expect(rules).toHaveLength(5)
  for (const rule of rules) expect(rule).toContain(':has([data-home-deferred-skeleton])')
  expect(rules.at(-1)).toContain('--home-route-reserve:809px')
  expect(rules[0]).toContain('3 * (var(--home-cell) + 107px) + var(--home-gap-weekends) + var(--home-height-games)')
  expect(rules[2]).toContain('2 * (var(--home-cell) + 107px)')
  expect(HOME_RESPONSIVE_WEB_CSS).toContain('min-height:var(--home-ssr-measured-height)!important')
})
