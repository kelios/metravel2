import {
  TRAVEL_FIRST_SCREEN,
  TRAVEL_FIRST_SCREEN_STYLES,
  buildTravelFirstScreenMeta,
  hasKnownWebFactCategoryTarget,
} from '@/components/travel/details/travelFirstScreenLayout'
import { METRICS } from '@/constants/layout'
import { Platform } from 'react-native'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { getTravelDetailsHeroStyles } from '@/components/travel/details/TravelDetailsHeroStyles'
import type { Travel } from '@/types/types'

const { buildSkeletonCSS, buildTravelSkeletonHtml } = require('../../../scripts/ssg-skeletons')

// #2904: mobile first screen of /travels/<slug> — h1 + meta above the gallery.
// The SSG shell (CommonJS, build time) cannot import the TS constants, so the
// numbers are duplicated there; this suite keeps both copies equal so the shell
// teardown cannot shift the hero (TRAVEL-DEFERRED-RESERVE-CLS-001).
describe('travel mobile first screen contract (#2904)', () => {
  const F = TRAVEL_FIRST_SCREEN

  it('uses the same breakpoint as useResponsive().isMobile', () => {
    expect(F.mobileMaxWidth).toBe(`${METRICS.breakpoints.tablet - 0.02}px`)
    expect(TRAVEL_FIRST_SCREEN_STYLES).toContain(`@media(max-width:${F.mobileMaxWidth}){`)
  })

  it('keeps the SSG shell geometry equal to the React stylesheet', () => {
    const css = buildSkeletonCSS()
    const mobile = css.match(/@media\(max-width:767\.98px\)\{(\.ssg-travel-wrap\{[^\n]*)\}\n/)?.[1] ?? ''
    expect(mobile).not.toBe('')
    expect(`${F.mobileMaxWidth}`).toBe('767.98px')

    // h1: same font and margins as the React heading. No clamp/overflow on
    // either side — post-deploy SEO check rejects a clipped travel H1.
    expect(css).toContain(
      `.ssg-travel-h1{margin:0 0 14px;font:700 ${F.titleFontSizePx}px/${F.titleLineHeight} `,
    )
    expect(mobile).toContain(
      `.ssg-travel-wrap>.ssg-travel-h1{margin:${F.titleMarginTopPx}px 0 ${F.titleMarginBottomPx}px}`,
    )
    expect(TRAVEL_FIRST_SCREEN_STYLES).toContain(
      `="title"]{order:-1;margin:${F.titleMarginTopPx}px 0 ${F.titleMarginBottomPx}px!important}`,
    )

    // Meta: the shell has no author/date values, so a bar reserves the exact
    // hit area and bottom margin of the React meta line.
    expect(mobile).toContain(
      `.ssg-travel-first-meta{display:block;width:62%;height:${F.metaReservePx}px;margin:0 0 ${F.metaMarginBottomPx}px;`,
    )
    expect(TRAVEL_FIRST_SCREEN_STYLES).toContain(
      `display:block;height:${F.metaReservePx}px;margin:0 0 ${F.metaMarginBottomPx}px;font:400 ${F.metaFontSizePx}px/${F.metaReservePx}px `,
    )

    expect(F.metaReservePx).toBe(44)
    expect(TRAVEL_FIRST_SCREEN_STYLES).toContain('[data-travel-author-link]{display:inline-block;min-width:44px;max-width:100%;overflow:hidden;text-overflow:ellipsis;vertical-align:top;outline-offset:-2px}')

    // Same mechanism on both sides: DOM order stays desktop, order:-1 lifts.
    expect(mobile).toContain('.ssg-travel-wrap>.ssg-travel-h1,.ssg-travel-first-meta{order:-1}')
    expect(css).toContain('.ssg-travel-first-meta{display:none}')
  })

  it('matches facts and action reserves on desktop with no mobile override', () => {
    const start = TRAVEL_FIRST_SCREEN_STYLES.indexOf(`@media(min-width:${F.desktopMinWidth}){`)
    const end = TRAVEL_FIRST_SCREEN_STYLES.indexOf(`@media(min-width:${F.sidebarMinWidth}){`, start + 1)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const preceding = TRAVEL_FIRST_SCREEN_STYLES.slice(0, start)
    const desktop = TRAVEL_FIRST_SCREEN_STYLES.slice(start, end)
    expect(preceding).not.toContain('data-travel-quick-facts-skeleton')
    expect(preceding).toContain('[data-testid="travel-details-desktop-related-nav-reserve"]{display:none!important}')
    expect(desktop).toContain('[data-testid="travel-details-quick-facts"]{margin-bottom:16px!important}')
    expect(desktop).toContain('[data-travel-quick-facts-skeleton]{row-gap:0!important}')
    expect(desktop).toContain('[data-travel-quick-facts-skeleton="category-target"] [data-travel-quick-facts-skeleton-meta]{min-height:44px!important}')
  })

  it('reserves one mobile navigation row instead of wrapping placeholder chips (#4417)', () => {
    const mobile = TRAVEL_FIRST_SCREEN_STYLES.split(`@media(min-width:${F.desktopMinWidth})`)[0]
    expect(mobile).toContain(`[data-travel-quick-jumps-placeholder]{min-height:${F.quickJumpsStickyPx}px;margin-top:0!important;margin-bottom:12px!important;overflow:hidden}`)
    expect(mobile).toContain('[data-travel-quick-jumps-placeholder]>div{flex-wrap:nowrap!important}')
    expect(TRAVEL_FIRST_SCREEN_STYLES.slice(mobile.length)).not.toContain('data-travel-quick-jumps-placeholder')
  })

  it('only reserves a clickable row for confirmed category IDs with a public label', () => {
    const travel = {
      travelAddress: [{ id: 8, categoryName: 'Родник' }],
      coordsMeTravel: [{ id: 8, categories: [113] }],
    } as unknown as Travel
    expect(hasKnownWebFactCategoryTarget(travel)).toBe(true)
    expect(hasKnownWebFactCategoryTarget({ ...travel, coordsMeTravel: [] })).toBe(false)
    expect(hasKnownWebFactCategoryTarget({
      travelAddress: [null, 'legacy string', { id: 8, categoryName: { name: 13, id: 113 } }],
      coordsMeTravel: [null, { id: 8, categories: [113] }],
    } as unknown as Travel)).toBe(false)
    expect(hasKnownWebFactCategoryTarget({ travelAddress: {}, coordsMeTravel: 'legacy' } as unknown as Travel)).toBe(false)
    expect(hasKnownWebFactCategoryTarget({ ...travel, travelAddress: [{ id: 9, categoryName: 'Родник' }] } as unknown as Travel)).toBe(false)
  })

  it('passes the post-deploy visible-H1 check for the generated travel shell', () => {
    const { injectSkeletonShell } = require('../../../scripts/ssg-skeletons')
    const { validateTravelHtml } = require('../../../scripts/post-deploy-seo-check')
    const html = injectSkeletonShell(
      '<!DOCTYPE html><html><head></head><body><div id="root"></div></body></html>',
      '/travels/test',
      { name: 'Маршрут', descriptionHtml: '<p>текст</p>' },
    )
    const codes = validateTravelHtml(html).map((issue: { code: string }) => issue.code)
    expect(codes).not.toContain('travel.h1.hidden')
    const reactTitleRule = TRAVEL_FIRST_SCREEN_STYLES.match(/="title"\]\{([^}]*)\}/)?.[1] ?? ''
    expect(reactTitleRule).toContain('order:-1')
    expect(reactTitleRule).not.toMatch(/overflow|line-clamp/)
  })

  it('places the SSG h1 and meta reserve before the gallery', () => {
    const html = buildTravelSkeletonHtml({ name: 'Маршрут', descriptionHtml: '<p>x</p>' })
    const firstScreen = html.indexOf('class="ssg-travel-first-screen"')
    const h1 = html.indexOf('<h1 class="ssg-travel-h1">Маршрут</h1>')
    const meta = html.indexOf('<div class="ssg-travel-first-meta ssg-pulse" aria-hidden="true"></div>')
    const crawlable = html.indexOf('class="ssg-travel-crawlable"')
    expect(firstScreen).toBeGreaterThan(-1)
    expect(h1).toBeGreaterThan(-1)
    expect(meta).toBeLessThan(firstScreen)
    expect(h1).toBeLessThan(meta)
    expect(meta).toBeLessThan(crawlable)
  })

  it('keeps desktop SSG order: the h1 stays aligned with the article column at ≥1280 px', () => {
    const css = buildSkeletonCSS()
    expect(css).toContain(
      '@media(min-width:1280px){.ssg-travel-wrap>.ssg-travel-h1{width:calc(100% - 323px);margin-left:323px}}',
    )
    // No ≥768 rule reorders the travel shell.
    const travelDesktopRules = css
      .split('\n')
      .filter((line: string) => /^@media\(min-width:[0-9]+px\)\{/.test(line) && line.includes('.ssg-travel-'))
    expect(travelDesktopRules.length).toBeGreaterThan(0)
    travelDesktopRules.forEach((line: string) => expect(line).not.toContain('order:'))
  })

  describe('buildTravelFirstScreenMeta', () => {
    const travel = (overrides: Partial<Travel> = {}) =>
      ({
        id: 1,
        name: 'Гродно',
        userName: 'Юля',
        monthName: 'Октябрь',
        year: '2019',
        number_days: 1,
        countryName: 'Беларусь',
        ...overrides,
      }) as Travel

    it('joins author, month year, days and country', () => {
      expect(buildTravelFirstScreenMeta(travel())).toBe('Юля · Октябрь 2019 · 1 день · Беларусь')
      expect(buildTravelFirstScreenMeta(travel({ number_days: 5 }))).toBe('Юля · Октябрь 2019 · 5 дней · Беларусь')
    })

    it('uses the exact trip day instead of the month when trip_date is set (#5308)', () => {
      expect(buildTravelFirstScreenMeta(travel({
        trip_date: '2026-03-14',
        monthName: 'Март',
        year: '2026',
        countryName: 'Польша',
      }))).toBe('Юля · 14 марта 2026 г. · 1 день · Польша')
      expect(buildTravelFirstScreenMeta(travel({ monthName: 'Март', year: '2026' }))).toBe('Юля · Март 2026 · 1 день · Беларусь')
    })

    it('skips missing parts without leaving separators', () => {
      expect(
        buildTravelFirstScreenMeta(travel({ monthName: '', year: '', number_days: 0 as any })),
      ).toBe('Юля · Беларусь')
      expect(
        buildTravelFirstScreenMeta(travel({ userName: '', countryName: '', monthName: '', year: '' } as any)),
      ).toBe('1 день')
    })
  })
})

// #4339: a heading reached by an in-article `#id` link must not land under the
// sticky quick-jumps bar. Every anchored heading gets the margin, not only the
// "Коротко" summary anchors, and the mobile value includes the bar height.
describe('article anchor offset (#4339)', () => {
  const F = TRAVEL_FIRST_SCREEN
  const targets =
    '[data-testid="travel-details-description"] :is(h2,h3,h4)[id],' +
    '[data-testid="travel-details-description"] :is(h2,h3,h4) span[id]'

  it('applies to any anchored heading in the description', () => {
    expect(TRAVEL_FIRST_SCREEN_STYLES).toContain(`${targets}{scroll-margin-top:max(${F.anchorGapPx}px,var(--article-reading-anchor-inset,0px))}`)
    expect(TRAVEL_FIRST_SCREEN_STYLES).not.toContain('[id^="travel-answer-"]')
  })

  it('matches heading ids, empty summary spans and editor anchors around heading text', () => {
    document.body.innerHTML = `<div data-testid="travel-details-description">
      <h3 id="wroclaw-2026">Вроцлав</h3>
      <h2 id="travel-answer-x"><span id="travel-answer-x-a"></span>Коротко</h2>
      <h3><span id="editor-anchor">Вроцлав</span></h3>
      <p id="not-a-heading">текст</p>
    </div>`
    const matched = [...document.querySelectorAll(targets)].map((el) => el.id)
    expect(matched).toEqual(['wroclaw-2026', 'travel-answer-x', 'travel-answer-x-a', 'editor-anchor'])
  })

  it('adds the sticky quick-jumps bar on mobile only', () => {
    const mobile = TRAVEL_FIRST_SCREEN_STYLES.split(`@media(max-width:${F.mobileMaxWidth}){`)[1].split('\n}\n')[0]
    expect(mobile).toContain(`${targets}{scroll-margin-top:max(${F.anchorGapPx + F.quickJumpsStickyPx}px,var(--article-reading-anchor-inset,0px))}`)
    const desktop = TRAVEL_FIRST_SCREEN_STYLES.split(`@media(min-width:${F.desktopMinWidth}){`)[1]
    expect(mobile).toContain('[data-testid="travel-details-scroll"]:has([data-travel-quick-jumps="true"]) [data-testid="article-reading-tools"]{--article-reading-tools-sticky-top:' + (F.quickJumpsStickyPx + 8) + 'px}')
    expect(desktop).not.toContain('scroll-margin-top')
    expect(desktop).not.toContain('--article-reading-tools-sticky-top')
  })

  it('matches the height of the sticky bar style', () => {
    // The bar is sticky on web only, so read its web branch.
    const original = Object.getOwnPropertyDescriptor(Platform, 'OS')
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' })
    try {
      const bar = getTravelDetailsHeroStyles({ background: '#fff', borderLight: '#eee', primary: '#000', boxShadows: {} } as never)
        .quickJumpStickyMobile as { position?: string; paddingTop?: number; paddingBottom?: number }
      expect(bar.position).toBe('sticky')
      expect(F.quickJumpsStickyPx).toBe(
        Number(bar.paddingTop) + Number(bar.paddingBottom) + DESIGN_TOKENS.touchTarget.minHeight + 1,
      )
    } finally {
      if (original) Object.defineProperty(Platform, 'OS', original)
    }
  })
})

describe('article entry lines above the text', () => {
  it('keeps the seasonal line alone on a phone and both lines on a desktop', () => {
    const rule = '[data-travel-article-teasers]:has(> [data-testid="travel-advent-teaser"])>:not([data-testid="travel-advent-teaser"]){display:none}'
    const [before, mobile] = TRAVEL_FIRST_SCREEN_STYLES.split(`@media(max-width:${TRAVEL_FIRST_SCREEN.mobileMaxWidth}){`)
    expect(before).not.toContain(rule)
    expect(mobile.split('\n}\n')[0]).toContain(rule)
    expect(mobile.split('\n}\n').slice(1).join()).not.toContain(rule)
  })
})
