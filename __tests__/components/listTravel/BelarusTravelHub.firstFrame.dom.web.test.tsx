/**
 * Шапка хаба `/travelsby`: с 768 px — один ряд (заголовок, описание в одну
 * строку, «Подробнее», ссылки на каталоги), на телефоне — прежняя колонка.
 *
 * Статический HTML один на все ширины (`width = 0` → телефонная шапка), поэтому
 * всё, что зависит от ширины, идёт через `BELARUS_HUB_LAYOUT`: React — по живой
 * ширине, первый кадр — `BELARUS_HUB_FIRST_FRAME_CSS`, который хаб выводит сам.
 * Настоящий серверный рендер react-native-web. Пиксельный замер — тем же HTML в
 * Chromium (`MT_FIRST_FRAME_OUT=<dir>` пишет страницы для Playwright-замера).
 */
import fs from 'node:fs'
import path from 'node:path'

let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let StyleSheet: { getSheet: () => { textContent: string } }
let BelarusTravelHub: typeof import('@/components/listTravel/BelarusTravelHub.web').default
let BELARUS_HUB_LAYOUT: typeof import('@/components/listTravel/belarusTravelHubLayout').BELARUS_HUB_LAYOUT
let BELARUS_HUB_FIRST_FRAME_CSS: string
let buildBreakpointLayoutCss: typeof import('@/utils/breakpointLayout').buildBreakpointLayoutCss
let colors: ReturnType<typeof import('@/constants/designSystem').getThemedColors>
let ruResources: Record<string, Record<string, string>>
let mockWide = false

const ru = (key: string) => {
  const [namespace, name] = key.split(':')
  return ruResources[namespace]?.[name] ?? key
}

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => colors, useTheme: () => ({ isDark: false }) }))
  // SSR: ширина 0 → isMobile true; после гидратации на широком экране — false.
  jest.doMock('@/components/listTravel/useCatalogCountryDictionary', () => ({ useCatalogCountryDictionary: () => ({}) }))
  jest.doMock('@/components/listTravel/useCountryDictionary', () => ({ useCountryDictionary: () => ({}) }))
  jest.doMock('@/hooks/useResponsive', () => ({ useBreakpoints: () => ({ isMobile: !mockWide }) }))
  jest.doMock('@/i18n/LocaleProvider', () => ({ useTranslation: () => ({ t: ru }) }))
  jest.doMock('@expo/vector-icons/Feather', () => {
    const react = require('react'), rn = require('react-native')
    return { __esModule: true, default: ({ size }: { size: number }) => react.createElement(rn.View, { style: { width: size, height: size } }) }
  })
  // Ссылка — настоящий `<a>` со стилями карточки или пилюли, без роутера.
  jest.doMock('@/components/ui/LinkPressable', () => {
    const react = require('react'), rn = require('react-native')
    return {
      __esModule: true,
      default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
        react.createElement(rn.View, { ...rest, href, role: 'link' }, children),
    }
  })
  ;({ createElement } = require('react'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  ;({ StyleSheet } = require('react-native'))
  colors = require('@/constants/designSystem').getThemedColors(false)
  ;({ ruResources } = require('@/i18n/locales/ru'))
  BelarusTravelHub = require('@/components/listTravel/BelarusTravelHub.web').default
  ;({ BELARUS_HUB_LAYOUT, BELARUS_HUB_FIRST_FRAME_CSS } = require('@/components/listTravel/belarusTravelHubLayout'))
  ;({ buildBreakpointLayoutCss } = require('@/utils/breakpointLayout'))
})

const render = (wide: boolean) => {
  mockWide = wide
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(createElement(BelarusTravelHub))
  return host
}

/** Объявления всех атомарных классов узла плюс инлайн-стиль — то, что применит браузер. */
const declarationsOf = (node: Element) =>
  [...node.classList]
    .map((name) => StyleSheet.getSheet().textContent.match(new RegExp(`\\.${name}\\{([^}]*)\\}`))?.[1] ?? '')
    .join(';') + ';' + (node.getAttribute('style') ?? '')

const normalize = (declaration: string) => declaration.replace(' !important', '').replace(/:\s+/, ':').trim()

/** Разметка без стилей узлов реестра: всё остальное между SSR и гидратацией обязано совпасть. */
const markupOutsideRegistry = (host: HTMLElement) => {
  const clone = host.cloneNode(true) as HTMLElement
  clone.querySelectorAll('[data-bp-layout]').forEach((node) => {
    node.removeAttribute('class')
    node.removeAttribute('style')
  })
  return clone.innerHTML
}

const wideRules = () =>
  Object.fromEntries(
    [...buildBreakpointLayoutCss(BELARUS_HUB_LAYOUT).matchAll(/\[data-bp-layout="([^"]+)"\]\{([^}]*)\}/g)].map((match) => [
      match[1],
      match[2].split(';').map(normalize).filter(Boolean),
    ]),
  )

describe('BelarusTravelHub: шапка в один ряд с 768 px, первый кадр = кадр после гидратации', () => {
  it('с 768 px первый кадр получает ряд, скрытую подпись, кегль заголовка и обрезку описания', () => {
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain('@media (min-width:768px){')
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain(
      '[data-bp-layout="travelsbyHub-hero"]{flex-direction:row !important;flex-wrap:wrap !important;align-items:center !important;gap:12px !important;padding-top:12px !important;padding-bottom:12px !important}',
    )
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain('[data-bp-layout="travelsbyHub-eyebrow"]{display:none !important}')
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain('[data-bp-layout="travelsbyHub-leadToggle"]{display:flex !important}')
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain(
      '[data-bp-layout="travelsbyHub-lead"]{white-space:nowrap !important;overflow:hidden !important;text-overflow:ellipsis !important}',
    )
  })

  it('правило первого кадра хаб выводит сам, в статическую разметку рядом с шапкой', () => {
    const ssr = render(false)
    expect(ssr.querySelector('style')?.textContent).toBe(BELARUS_HUB_FIRST_FRAME_CSS)
  })

  it('SSR (width 0) и широкий рендер различаются только стилями узлов реестра', () => {
    const ssr = render(false)
    const hydrated = render(true)
    expect(markupOutsideRegistry(ssr)).toBe(markupOutsideRegistry(hydrated))
    // Описание целиком и кнопка есть уже в статической разметке.
    expect(ssr.querySelector('[data-bp-layout="travelsbyHub-lead"]')?.textContent).toBe(ru('sharedStatic:travelsByHub.description'))
    expect(ssr.querySelector('[data-bp-layout="travelsbyHub-leadToggle"]')?.textContent).toBe('Подробнее')
    expect(ssr.querySelector('h1')?.getAttribute('data-bp-layout')).toBe('travelsbyHub-title')
  })

  it('широкий рендер применяет ровно те объявления, что CSS даёт первому кадру', () => {
    const hydrated = render(true)
    const rules = wideRules()
    expect(Object.keys(rules).sort()).toEqual([
      'travelsbyHub-eyebrow',
      'travelsbyHub-hero',
      'travelsbyHub-lead',
      'travelsbyHub-leadToggle',
      'travelsbyHub-title',
    ])
    for (const [key, declarations] of Object.entries(rules)) {
      const node = hydrated.querySelector(`[data-bp-layout="${key}"]`)
      expect(node).not.toBeNull()
      const applied = declarationsOf(node!).split(';').map(normalize)
      for (const declaration of declarations) expect(applied).toContain(declaration)
    }
  })

  it('на телефоне шапка остаётся колонкой: подпись видна, кнопка «Подробнее» скрыта', () => {
    const ssr = render(false)
    expect(declarationsOf(ssr.querySelector('[data-bp-layout="travelsbyHub-hero"]')!)).toContain('flex-direction:column')
    expect(declarationsOf(ssr.querySelector('[data-bp-layout="travelsbyHub-eyebrow"]')!)).toContain('display:flex')
    expect(declarationsOf(ssr.querySelector('[data-bp-layout="travelsbyHub-leadToggle"]')!)).toContain('display:none')
    expect(ssr.querySelector('h1')?.getAttribute('style')).toContain('font-size:32px')
  })

  it('ссылки на каталоги: на телефоне чипы, с 768 px — текстовые ссылки уже в первом кадре', () => {
    const { CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS } = require('@/components/listTravel/catalogEntryLinksLayout')
    expect(CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS).toContain('@media (min-width:768px){')
    expect(CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS).toContain(
      '[data-bp-layout="catalogEntryLinks-group"]{flex-wrap:nowrap !important;gap:0px !important;padding-left:0px !important;padding-right:0px !important}',
    )
    expect(CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS).toContain(
      '[data-bp-layout="catalogEntryLinks-link"]{padding-left:8px !important;padding-right:8px !important;border-width:0px !important}',
    )
    expect(CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS).toContain(
      '[data-bp-layout="catalogEntryLinks-linkText"]{text-decoration-line:underline !important}',
    )

    const ssr = render(false)
    // Правило первого кадра хаб выводит вместе со своим, а не через общий critical CSS.
    expect(ssr.querySelector('style')?.textContent).toContain(CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS)
    const pills = [...ssr.querySelectorAll('[data-bp-layout="catalogEntryLinks-link"]')]
    expect(pills.map((node) => node.getAttribute('href'))).toEqual(['/search', '/places', '/map', null])
    expect(pills[3].getAttribute('aria-hidden')).toBe('true')
    expect(pills[3].getAttribute('role')).toBeNull()
    expect(pills[3].getAttribute('tabindex')).toBeNull()
    expect(declarationsOf(pills[3])).toContain('opacity:0')
    for (const pill of pills) {
      expect(declarationsOf(pill)).toContain('border-top-width:1px')
      expect(declarationsOf(pill)).toContain('padding-left:12px')
    }

    const wide = render(true)
    const group = declarationsOf(wide.querySelector('[data-bp-layout="catalogEntryLinks-group"]')!)
    expect(group).toContain('flex-wrap:nowrap')
    expect(group).toContain('padding-left:0px')
    for (const link of wide.querySelectorAll('[data-bp-layout="catalogEntryLinks-link"]')) {
      expect(declarationsOf(link)).toContain('border-top-width:0px')
      expect(declarationsOf(link)).toContain('padding-left:8px')
      // Тач-таргет текстовой ссылки остаётся 44 px.
      expect(declarationsOf(link)).toContain('min-height:44px')
    }
    for (const text of wide.querySelectorAll('[data-bp-layout="catalogEntryLinks-linkText"]')) {
      // RNW сводит `textDecorationLine` к сокращению `text-decoration`.
      expect(declarationsOf(text)).toContain('text-decoration:underline')
    }
  })

  it('«Подробнее» в широкой шапке разворачивает описание, «Свернуть» возвращает одну строку', async () => {
    const { act } = require('react')
    const { createRoot } = require('react-dom/client')
    const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const previous = actEnvironment.IS_REACT_ACT_ENVIRONMENT
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
    mockWide = true
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    try {
      await act(async () => root.render(createElement(BelarusTravelHub)))
      const toggle = () => host.querySelector<HTMLElement>('[data-testid="belarus-hub-lead-toggle"]')!
      const lead = () => host.querySelector('[data-testid="belarus-hub-lead"]')!
      expect(toggle().getAttribute('aria-expanded')).toBe('false')
      expect(lead().getAttribute('data-bp-layout')).toBe('travelsbyHub-lead')

      await act(async () => toggle().click())
      // Без метки правило обрезки описание не трогает; заголовок и описание —
      // каждый в своей строке, даже если короткий заголовок и текст влезли бы в одну.
      expect(lead().hasAttribute('data-bp-layout')).toBe(false)
      expect(declarationsOf(lead())).toContain('flex-basis:100%')
      expect(declarationsOf(host.querySelector('h1')!).split(';').map(normalize)).toContain('flex-basis:100%')
      expect(toggle().getAttribute('aria-expanded')).toBe('true')
      expect(toggle().textContent).toBe('Свернуть')

      await act(async () => toggle().click())
      expect(lead().getAttribute('data-bp-layout')).toBe('travelsbyHub-lead')
      expect(host.querySelector('h1')?.getAttribute('style')).not.toContain('flex-basis')
      expect(toggle().textContent).toBe('Подробнее')
    } finally {
      await act(async () => root.unmount())
      host.remove()
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = previous
    }
  })

  it('страницы для пиксельного замера в Chromium (MT_FIRST_FRAME_OUT)', () => {
    const outDir = process.env.MT_FIRST_FRAME_OUT
    if (!outDir) return
    fs.mkdirSync(outDir, { recursive: true })
    // Хаб сам несёт своё правило первого кадра, поэтому странице хватает листа RNW.
    for (const [name, host] of Object.entries({ ssr: render(false), hydrated: render(true) })) {
      const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${StyleSheet.getSheet().textContent}</style></head><body style="margin:0;font-family:system-ui"><div style="padding:0 16px">${host.innerHTML}</div></body></html>`
      fs.writeFileSync(path.join(outDir, `${name}.html`), html)
    }
    expect(fs.existsSync(path.join(outDir, 'ssr.html'))).toBe(true)
  })
})
