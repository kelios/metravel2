/**
 * Шапка каталога `/travelsby`: заголовок и одна лента управления. С 768 px они
 * стоят в одной строке, на телефоне лента под заголовком.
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
  host.innerHTML = renderToStaticMarkup(createElement(BelarusTravelHub, { topicsOpen: false, onTopicsToggle: () => {} }))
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

const hrefsOf = (node: Element) => [...node.querySelectorAll('[href]')].map((link) => link.getAttribute('href'))

describe('BelarusTravelHub: одна строка управления, первый кадр = кадр после гидратации', () => {
  it('с 768 px первый кадр ставит заголовок и ленту в одну строку', () => {
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain('@media (min-width:768px){')
    expect(BELARUS_HUB_FIRST_FRAME_CSS).toContain('[data-bp-layout="travelsbyHub-row"]{flex-direction:row !important;')
    expect(render(false).querySelector('style')?.textContent).toBe(BELARUS_HUB_FIRST_FRAME_CSS)
  })

  it('SSR (width 0) и широкий рендер различаются только стилями узлов реестра', () => {
    const ssr = render(false)
    expect(markupOutsideRegistry(ssr)).toBe(markupOutsideRegistry(render(true)))
    expect(declarationsOf(ssr.querySelector('[data-bp-layout="travelsbyHub-row"]')!)).toContain('flex-direction:column')
  })

  it('широкий рендер применяет ровно те объявления, что CSS даёт первому кадру', () => {
    const hydrated = render(true)
    const rules = wideRules()
    expect(Object.keys(rules).sort()).toEqual(['travelsbyHub-controls', 'travelsbyHub-row', 'travelsbyHub-title'])
    for (const [key, declarations] of Object.entries(rules)) {
      const node = hydrated.querySelector(`[data-bp-layout="${key}"]`)
      expect(node).not.toBeNull()
      const applied = declarationsOf(node!).split(';').map(normalize)
      for (const declaration of declarations) expect(applied).toContain(declaration)
    }
  })

  it('свёрнутая панель остаётся в статической разметке со всеми ссылками хаба', () => {
    const { BELARUS_TRAVEL_CITY_LINKS, BELARUS_TRAVEL_THEME_LINKS } = require('@/components/listTravel/belarusTravelHubModel')
    const ssr = render(false)
    const panel = ssr.querySelector('[data-testid="belarus-hub-topics"]')!
    expect(declarationsOf(panel)).toContain('display:none')
    expect(panel.querySelector('[data-testid="belarus-hub-lead"]')?.textContent).toBe(ru('sharedStatic:travelsByHub.description'))
    expect(hrefsOf(panel)).toEqual([
      ...[...BELARUS_TRAVEL_THEME_LINKS, ...BELARUS_TRAVEL_CITY_LINKS].map((item: { href: string }) => item.href),
      '/search', '/places', '/map', '/search?countries=25',
    ])
    // Заголовок страницы и заголовок каталога не прячутся вместе с панелью.
    expect(panel.querySelector('h1')).toBeNull()
    expect([...ssr.querySelectorAll('h2')].filter((node) => !panel.contains(node)).map((node) => node.textContent))
      .toEqual([ru('sharedStatic:travelsByHub.catalogHeading')])
  })

  it('фильтры каталога приходят в ту же ленту после «Идей и городов», кнопка раскрывает панель', async () => {
    const { act, useState } = require('react')
    const { createRoot } = require('react-dom/client')
    const { CatalogHubControlsContext } = require('@/components/listTravel/catalogHubControlsContext')
    const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const previous = actEnvironment.IS_REACT_ACT_ENVIRONMENT
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = true
    mockWide = true
    const host = document.body.appendChild(document.createElement('div'))
    const root = createRoot(host)
    // Как экран `/travelsby`: состояние панели живёт над хабом.
    const Screen = ({ instance }: { instance: string }) => {
      const [topicsOpen, setTopicsOpen] = useState(false)
      return createElement(BelarusTravelHub, { key: instance, topicsOpen, onTopicsToggle: () => setTopicsOpen((open: boolean) => !open) })
    }
    const show = (instance: string) => act(async () => root.render(
      createElement(CatalogHubControlsContext.Provider, { value: controls }, createElement(Screen, { instance })),
    ))
    const controls = { origin: null, filters: createElement('i', { 'data-testid': 'filters' }) }
    try {
      await show('shell')
      const toggle = host.querySelector<HTMLElement>('[data-testid="belarus-hub-topics-toggle"]')!
      const rail = host.querySelector('[data-testid="catalog-controls-rail"]')!
      const filters = rail.querySelector('[data-testid="filters"]')!
      expect(rail.contains(toggle)).toBe(true)
      expect(toggle.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      const panel = () => host.querySelector('[data-testid="belarus-hub-topics"]')!
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      await act(async () => toggle.click())
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(declarationsOf(panel())).not.toContain('display:none')

      // Пришёл чанк каталога: хаб смонтирован заново, панель остаётся открытой.
      await show('catalog')
      expect(declarationsOf(panel())).not.toContain('display:none')
      await act(async () => host.querySelector<HTMLElement>('[data-testid="belarus-hub-topics-toggle"]')!.click())
      expect(declarationsOf(panel())).toContain('display:none')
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
