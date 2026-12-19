import fs from 'fs'
import path from 'path'
import { DESIGN_COLORS } from '@/constants/designSystem'
import { getMapSeoDescription, getMapSeoTitle } from '@/constants/mapSeo'
import { translate as i18nT } from '@/i18n'
import { getSeasonalThemeBootScript } from '@/utils/seasonalThemeBootScript'
import { SECRET_LINK_ROUTE_PATHS } from '@/utils/secretLinkRoutes'
import { serializeForInlineScript } from '@/utils/webViewBridge'

const { injectMeta } = require('@/scripts/postprocess-route-shells')
const { normalizeHeadCharset } = require('@/scripts/lib/htmlCharset')
const { normalizeMetaDescription } = require('@/scripts/lib/htmlMetaDescription')
const { getStoredTravelSeoDescription } = require('@/utils/seoText')
const DESCRIPTION_SELECTORS = ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']

// Compile the actual source getter with its production inputs, not a copied IIFE.
function loadCriticalHeadScript(): string {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'app/+html.tsx'), 'utf8')
  const marker = 'const getCriticalHeadScript = '
  const start = source.indexOf(marker)
  const end = source.indexOf('\nexport default function Root', start)
  expect(start).toBeGreaterThan(-1)
  expect(end).toBeGreaterThan(start)
  const getter = source.slice(start + marker.length, end).trim()
  return new Function(
    'i18nT', 'SITE_BRAND', 'getMapSeoTitle', 'getMapSeoDescription', 'SECRET_LINK_ROUTE_PATHS', 'DESIGN_COLORS', 'getSeasonalThemeBootScript',
    'serializeForInlineScript',
    `return (${getter})()`,
  )(i18nT, 'MeTravel', getMapSeoTitle, getMapSeoDescription, SECRET_LINK_ROUTE_PATHS, DESIGN_COLORS, getSeasonalThemeBootScript, serializeForInlineScript)
}

function runCriticalHead(doc: Document, pathname: string): void {
  const win = { location: { pathname }, localStorage: { getItem: () => 'light' }, matchMedia: () => ({ matches: false }) }
  // The pre-existing canonical observer is irrelevant to this synchronous parser check.
  new Function('window', 'document', 'MutationObserver', 'setTimeout', loadCriticalHeadScript())(win, doc, undefined, jest.fn())
}

function appendDescriptions(doc: Document, values: string[], marked = false): void {
  DESCRIPTION_SELECTORS.forEach((selector, index) => {
    const [, attr, value] = selector.match(/\[(name|property)="([^"]+)"\]/)!
    const el = doc.createElement('meta')
    el.setAttribute(attr, value)
    el.setAttribute('content', values[index])
    if (marked) el.setAttribute('data-ssg-description', 'true')
    doc.head.appendChild(el)
  })
}

describe('critical head fallback', () => {
  it('keeps the author landing identity before hydration without closing it to indexing', () => {
    const doc = document.implementation.createHTMLDocument('MeTravel')
    runCriticalHead(doc, '/become-author')
    expect(doc.title).toBe(i18nT('seoStatic:root.becomeAuthor.title'))
    expect(doc.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(i18nT('seoStatic:root.becomeAuthor.description'))
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://metravel.by/become-author')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '').not.toMatch(/noindex/)
  })

  it('does not replace SSR travel SEO title or social titles with a slug during bootstrap (#4226)', () => {
    const stored = 'Озеро Глубокое: «к берегу» & <озеро>'
    const html = injectMeta('<html><head><title>MeTravel</title></head><body><h1>Озеро Глубокое</h1></body></html>', {
      title: stored, description: 'Маршрут к озеру', canonical: 'https://metravel.by/travels/ozero-glubokoe',
    })
    expect(html).toContain('&amp; &lt;озеро&gt;')
    const doc = new DOMParser().parseFromString(html, 'text/html')
    runCriticalHead(doc, '/travels/ozero-glubokoe')
    expect(doc.title).toBe(stored)
    expect(doc.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(stored)
    expect(doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(stored)
    expect(doc.querySelector('h1')?.textContent).toBe('Озеро Глубокое')
  })

  it('deduplicates the boot canonical and yields to the next route before history changes', () => {
    const doc = document.implementation.createHTMLDocument('MeTravel')
    const win = { location: { pathname: '/books' }, localStorage: { getItem: () => 'light' }, matchMedia: () => ({ matches: false }) }
    const disconnect = jest.fn()
    let notify!: () => void
    class FakeObserver {
      constructor(callback: () => void) { notify = callback }
      observe = jest.fn()
      disconnect = disconnect
    }
    const canonical = doc.createElement('link')
    canonical.rel = 'canonical'
    canonical.href = 'https://metravel.by/books/[slug]'
    doc.head.append(canonical)
    new Function('window', 'document', 'MutationObserver', 'setTimeout', loadCriticalHeadScript())(win, doc, FakeObserver, jest.fn())

    expect(canonical.href).toBe('https://metravel.by/books')
    doc.head.append(canonical.cloneNode())
    notify()
    expect(doc.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(disconnect).not.toHaveBeenCalled()

    const nextCanonical = 'https://metravel.by/books/belarus-follow-the-towers'
    canonical.href = nextCanonical
    notify()
    expect(win.location.pathname).toBe('/books')
    expect(canonical.href).toBe(nextCanonical)
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it.each(['ordinary', 'generic-prefix'])('preserves one SSG description per owner before the app loads (%s), with charset first and descriptions before the script', kind => {
    const stored = kind === 'ordinary'
      ? 'Прогулка по старому городу: замок, набережная и тихие улицы. Советы для самостоятельной поездки.'
      : `${i18nT('seoStatic:critical.generic.platformDescriptionPrefix')} для прогулок по Минску и самостоятельных поездок по Беларуси.`
    const description = getStoredTravelSeoDescription(stored)
    expect(description).toBe(stored)
    const title = 'Прогулка по Минску | MeTravel'
    const canonical = 'https://metravel.by/travels/minsk'
    const criticalScript = `<script id="critical-head-test">${loadCriticalHeadScript()}</script>`
    const base = `<html><head><meta charset="utf-8"/><title>Old</title>${criticalScript}</head><body></body></html>`
    const html = normalizeMetaDescription(normalizeHeadCharset(injectMeta(base, { title, description, canonical })))
    const scriptOffset = html.indexOf('<script id="critical-head-test">')
    const doc = new DOMParser().parseFromString(`${html.slice(0, scriptOffset)}</head><body></body></html>`, 'text/html')

    expect(html).toMatch(/^<html><head><meta charset="utf-8"\/>/)
    expect(html.match(/data-ssg-description="true"/g)).toHaveLength(3)
    for (const selector of DESCRIPTION_SELECTORS) {
      const rendered = new DOMParser().parseFromString(html, 'text/html').querySelectorAll(selector)
      expect(rendered).toHaveLength(1)
      expect(rendered[0].getAttribute('data-ssg-description')).toBe('true')
      const metaOffset = html.indexOf(rendered[0].outerHTML.replace(/>$/, '/>'))
      expect(metaOffset).toBeGreaterThanOrEqual(0)
      expect(metaOffset).toBeLessThan(scriptOffset)
      expect(doc.querySelectorAll(selector)).toHaveLength(1)
    }
    runCriticalHead(doc, '/travels/minsk')

    for (const selector of DESCRIPTION_SELECTORS) {
      expect(doc.querySelectorAll(selector)).toHaveLength(1)
      expect(doc.querySelector(selector)?.getAttribute('content')).toBe(description)
    }
    expect(doc.title).toBe(title)
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(canonical)
  })

  it('keeps non-generic descriptions already present in each head owner', () => {
    const doc = document.implementation.createHTMLDocument('SSG title')
    const descriptions = ['Main article description', 'Open Graph description', 'Twitter description']
    appendDescriptions(doc, descriptions)
    runCriticalHead(doc, '/travels/minsk')
    DESCRIPTION_SELECTORS.forEach((selector, index) => {
      expect(doc.querySelectorAll(selector)).toHaveLength(1)
      expect(doc.querySelector(selector)?.getAttribute('content')).toBe(descriptions[index])
    })
  })

  it('retains the old fallback for the same generic-prefix text without SSG provenance', () => {
    const doc = document.implementation.createHTMLDocument('MeTravel')
    const generic = `${i18nT('seoStatic:critical.generic.platformDescriptionPrefix')} для прогулок по Минску и самостоятельных поездок по Беларуси.`
    appendDescriptions(doc, [generic, generic, generic])
    runCriticalHead(doc, '/travels/old-town')
    const expected = i18nT('seoStatic:critical.travel.descriptionPrefix').replace('{{value1}}', 'Old town')
    for (const selector of DESCRIPTION_SELECTORS) expect(doc.querySelector(selector)?.getAttribute('content')).toBe(expected)
  })

  it.each(['', '   ', '\u00a0'])('does not freeze a blank marked description (%p)', blank => {
    const doc = document.implementation.createHTMLDocument('MeTravel')
    appendDescriptions(doc, [blank, blank, blank], true)
    runCriticalHead(doc, '/travels/old-town')
    const expected = i18nT('seoStatic:critical.travel.descriptionPrefix').replace('{{value1}}', 'Old town')
    for (const selector of DESCRIPTION_SELECTORS) expect(doc.querySelector(selector)?.getAttribute('content')).toBe(expected)
  })

  it.each([
    ['/', 'seoStatic:root.home.description'],
    ['/search', 'seoStatic:root.search.description'],
    ['/map', null],
    ['/articles', 'seoStatic:root.articles.description'],
    ['/quests', 'seoStatic:root.quests.description'],
    ['/profile', 'seoStatic:root.default.description'],
  ])('retains absent and generic description fallbacks for %s', (pathname, translationKey) => {
    const expected = translationKey ? i18nT(translationKey) : getMapSeoDescription()
    for (const existing of ['', i18nT('seoStatic:critical.generic.loadingDescription')]) {
      const doc = document.implementation.createHTMLDocument('MeTravel')
      if (existing) appendDescriptions(doc, [existing, existing, existing])
      runCriticalHead(doc, pathname)
      for (const selector of DESCRIPTION_SELECTORS) {
        expect(doc.querySelectorAll(selector)).toHaveLength(1)
        expect(doc.querySelector(selector)?.getAttribute('content')).toBe(expected)
      }
      if (pathname === '/profile') expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow')
    }
  })

  it.each([
    ['/travels/old-town', 'seoStatic:critical.travel.descriptionPrefix'],
    ['/article/old-town', 'seoStatic:critical.article.descriptionPrefix'],
  ])('retains the named route fallback for %s', (pathname, translationKey) => {
    const doc = document.implementation.createHTMLDocument('MeTravel')
    runCriticalHead(doc, pathname)
    const expected = i18nT(translationKey).replace('{{value1}}', 'Old town')
    for (const selector of DESCRIPTION_SELECTORS) expect(doc.querySelector(selector)?.getAttribute('content')).toBe(expected)
  })

  it('keeps explicit home title and description in +html fallback script', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    expect(source).toContain("const HOME_TITLE = i18nT('seoStatic:root.home.title')")
    expect(source).toContain("const HOME_DESCRIPTION = i18nT('seoStatic:root.home.description')")
    expect(source).toContain("meta[name=\"description\"]")
    expect(source).not.toContain('Идеи поездок на выходные и книга путешествий | MeTravel')
    expect(source).not.toContain('собирайте красивую книгу поездок в PDF')
  })

  it('keeps dedicated article fallback title and description in +html fallback script', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    expect(source).toContain("const ARTICLE_FALLBACK_TITLE = i18nT('seoStatic:root.article.title')")
    expect(source).toContain("const ARTICLE_FALLBACK_DESCRIPTION = i18nT('seoStatic:root.article.description')")
    expect(source).toContain("p.indexOf('/article/')===0")
  })

  it('replaces generic travel title/description fallbacks and noindexes service routes early', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    expect(source).toContain("i18nT('seoStatic:critical.generic.travelTitle')")
    expect(source).toContain("i18nT('seoStatic:critical.generic.loadingDescription')")
    expect(source).toContain("normalized==='/travel/new'")
    expect(source).toContain("normalized==='/travels/create'")
    expect(source).toContain("isAssetLikePath(path)")
    expect(source).toContain("upsertMeta('meta[name=\"robots\"]',{name:'robots'},routeMeta.robots||'noindex, nofollow')")
  })

  it('allows large image previews on production pages', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    // #2756: один источник с клиентским менеджером head (`utils/webHeadManager`).
    expect(source).toContain('content={siteDefaultRobots()}')

    const { siteDefaultRobots } = require('@/utils/seo') as typeof import('@/utils/seo')
    const originalSiteUrl = process.env.EXPO_PUBLIC_SITE_URL
    try {
      process.env.EXPO_PUBLIC_SITE_URL = 'https://metravel.by'
      expect(siteDefaultRobots()).toBe('max-image-preview:large')
    } finally {
      if (originalSiteUrl === undefined) delete process.env.EXPO_PUBLIC_SITE_URL
      else process.env.EXPO_PUBLIC_SITE_URL = originalSiteUrl
    }
  })

  it('keeps browser zoom available in the web viewport contract', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    expect(source).toContain('viewport-fit=cover,maximum-scale=5')
    expect(source).not.toContain('user-scalable=no')
    expect(source).not.toContain('maximum-scale=1')
  })

  it('wires the shared map head bootstrap script for early CSS and tile preconnect', () => {
    const filePath = path.resolve(process.cwd(), 'app/+html.tsx')
    const source = fs.readFileSync(filePath, 'utf8')

    expect(source).toContain("import { buildMapHeadBootstrapScript } from '@/utils/mapHeadBootstrap'")
    expect(source).toContain('buildMapHeadBootstrapScript()')
    expect(source.indexOf('getStorageHardeningScript()')).toBeLessThan(
      source.indexOf('buildMapHeadBootstrapScript()'),
    )
    expect(source.indexOf('buildMapHeadBootstrapScript()')).toBeLessThan(
      source.indexOf('getCriticalHeadScript()'),
    )
  })
})
