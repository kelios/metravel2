import fs from 'fs'
import path from 'path'
import type React from 'react'

// #3231: страница /app отдаёт ссылки на витрины и разметку MobileApplication уже
// в серверном HTML — без JS. Ссылки и идентификаторы — из `constants/appIdentity`.
let createElement: typeof import('react').createElement
let renderToStaticMarkup: typeof import('react-dom/server').renderToStaticMarkup
let AppDownloadScreen: React.ComponentType
let identity: typeof import('@/constants/appIdentity')

// `LinkPressable` офлайн-библиотеки берёт `Link` и `router` (#4389).
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
  router: require('../helpers/expoRouterMock').mockExpoRouterSingleton,
}))
jest.mock('@/components/layout/CustomHeader', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }))
jest.mock('@/hooks/useDeviceStorePlatform', () => ({ useDeviceStorePlatform: () => null }))

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // Сборка web берёт `.web.tsx`; jest-expo резолвит native-вариант — подменяем явно.
  jest.doMock('@/components/appDownload/AppDownloadJsonLd', () =>
    jest.requireActual('@/components/appDownload/AppDownloadJsonLd.web'))
  ;({ createElement } = require('react'))
  ;({ renderToStaticMarkup } = require('react-dom/server.node'))
  AppDownloadScreen = require('@/app/app').default
  identity = require('@/constants/appIdentity')
})

const renderPage = () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(createElement(AppDownloadScreen))
  return host
}

it('nests feature and installation item headings directly under their section headings', () => {
  const host = renderPage()
  const headings = Array.from(host.querySelectorAll('h1,h2,h3,h4'))
  for (const [label, childCount] of [['Что внутри', 4], ['Как установить', 4]] as const) {
    const index = headings.findIndex(node => node.tagName === 'H2' && node.textContent === label)
    expect(index).toBeGreaterThan(0)
    const nextSection = headings.findIndex((node, at) => at > index && node.tagName === 'H2')
    const children = headings.slice(index + 1, nextSection < 0 ? undefined : nextSection)
    expect(children.map(node => node.tagName)).toEqual(Array(childCount).fill('H3'))
    if (label === 'Как установить') expect(children.at(-1)?.textContent).toBe('Как обновить вручную')
  }
})

it('renders both store buttons as real links in the server HTML', () => {
  const host = renderPage()
  for (const url of [identity.APP_STORE_APP_URL, identity.GOOGLE_PLAY_APP_URL]) {
    // Кнопки витрин стоят в начале и в конце страницы.
    const links = Array.from(host.querySelectorAll(`a[href="${url}"]`))
    expect(links.length).toBeGreaterThanOrEqual(1)
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
  }
  expect(identity.APP_STORE_APP_URL).toContain('id6801264369')
  expect(identity.GOOGLE_PLAY_APP_URL).toContain('id=by.metravel.app')
})

// Серверная разметка узкая на любой ширине: если ряда QR в ней нет, гидратация
// на desktop вставляет его и сдвигает всё ниже hero (192 px на 1280 и 1024).
it('keeps the desktop QR row in the server HTML for critical CSS to show (#4638)', () => {
  const row = renderPage().querySelector('[data-bp-layout="app-download-storeQr"]')
  expect(row?.children).toHaveLength(2)
  const { buildBreakpointLayoutCss } = require('@/utils/breakpointLayout')
  const { APP_DOWNLOAD_LAYOUT } = require('@/components/appDownload/appDownloadLayout')
  expect(buildBreakpointLayoutCss(APP_DOWNLOAD_LAYOUT))
    .toContain('[data-bp-layout="app-download-storeQr"]{display:flex !important}')
})

it('renders the offline library as a real /offline link in the server HTML (#4120)', () => {
  const link = renderPage().querySelector('#offline a[href="/offline"]')
  expect(link).not.toBeNull()
  expect(link?.textContent?.trim().length).toBeGreaterThan(0)
})

it('declares the app as MobileApplication for Android and iOS', () => {
  const script = renderPage().querySelector('script[type="application/ld+json"][data-seo-jsonld="app-download"]')
  expect(script).not.toBeNull()
  const graph = JSON.parse(script!.textContent || '{}')['@graph'] as Record<string, unknown>[]
  expect(graph.map((node) => [node['@type'], node.operatingSystem, node.identifier, node.installUrl])).toEqual([
    ['MobileApplication', 'Android', identity.ANDROID_APP_PACKAGE, identity.GOOGLE_PLAY_APP_URL],
    ['MobileApplication', 'iOS', identity.APP_STORE_APP_ID, identity.APP_STORE_APP_URL],
  ])
  for (const node of graph) expect(node.publisher).toEqual({ '@id': 'https://metravel.by/#organization' })
})

it('lists the same store apps as related_applications in the web manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'manifest.json'), 'utf8'))
  expect(manifest.prefer_related_applications).toBe(false)
  expect(manifest.related_applications).toEqual([
    { platform: 'play', url: identity.GOOGLE_PLAY_APP_URL, id: identity.ANDROID_APP_PACKAGE },
    { platform: 'itunes', url: identity.APP_STORE_APP_URL },
  ])
})

it('explains the limits of saved offline content without promising an offline map', () => {
  const host = renderPage()
  const text = host.textContent || ''
  expect(text).toContain('Перед поездкой: что доступно офлайн')
  expect(text).toContain('«Сохранить офлайн» (для квеста — «Скачать офлайн»)')
  expect(text).toContain('«Офлайн-материалы» без сети')
  expect(text).toContain('для подгрузки новых областей и построения новых маршрутов нужен интернет')
  expect(text).not.toContain('путеводители — офлайн')
  const script = host.querySelector('script[data-seo-jsonld="app-download"]')
  const graph = JSON.parse(script!.textContent || '{}')['@graph'] as { description: string }[]
  expect(graph.every(node => !/офлайн/i.test(node.description))).toBe(true)
})
