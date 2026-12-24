import type React from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let renderToString: typeof import('react-dom/server').renderToString
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let Description: React.ComponentType<{ htmlContent: string; serverSanitized: boolean; noBox: boolean; analyticsTravelId?: number; contentLang?: string; readingTarget?: { articleId: number; path: string } }>
const trackTravelDetailAction = jest.fn()
let Provider: React.Provider<unknown>
let rendererImports = 0
let renderDeferredBody: () => React.ReactElement | null = () => null
// #4418: в серверном бандле остров строит `buildArticleBodyIslandHtml`, клиент читает его
// из документа. Jest не подставляет `process.env.EXPO_SERVER`, фазу задаёт тест.
let serverPhase = false
const serverRender = <T,>(render: () => T): T => {
  serverPhase = true
  try {
    return render()
  } finally {
    serverPhase = false
  }
}

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/utils/travelDetailAnalytics', () => ({ trackTravelDetailAction }))
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => ({ text: 'black', textMuted: 'gray', surface: 'white' }) }))
  jest.doMock('@/components/travel/DeferredStableContent', () =>
    jest.requireActual('@/components/travel/DeferredStableContent.web'))
  jest.doMock('@/components/travel/reading/ArticleReadingTools', () => ({
    __esModule: true, default: () => createElement('div', { 'data-testid': 'article-reading-tools' }),
  }))
  jest.doMock('@/components/travel/StableContent', () => {
    rendererImports += 1
    return { __esModule: true, default: () => renderDeferredBody() }
  })
  jest.doMock('@/components/travel/stableContent/articleBodyIslandSource', () => {
    const actual = jest.requireActual('@/components/travel/stableContent/articleBodyIslandSource')
    const { buildArticleBodyIslandHtml } = jest.requireActual('@/components/travel/stableContent/articleBodyIsland')
    return {
      ...actual,
      resolveArticleBodyIsland: (html: string, media: null, key: string) =>
        serverPhase ? buildArticleBodyIslandHtml(html, media) : actual.resolveArticleBodyIsland(html, media, key),
    }
  })
  jest.doMock('@/components/travel/TravelDescriptionHtml', () =>
    jest.requireActual('@/components/travel/TravelDescriptionHtml.web'))
  ;({ createElement, act } = require('react'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  Description = require('@/components/travel/TravelDescription').default
  Provider = require('@/components/travel/details/travelLoaderData').TravelLoaderDataContext.Provider
})

const PHOTO = 'https://metravel.by/travel-description-image/42/description/photo.webp'
const ladder = (widths: number[]) => widths.map((w) => `${PHOTO}?w=${w} ${w}w`).join(', ')
const DESKTOP_SRCSET = ladder([480, 800, 960, 1600])
const MOBILE_SRCSET = ladder([480, 800])
const SIZES = '(max-width: 768px) 100vw, (max-width: 1439px) 720px, 920px'

it.each([390, 768, 1440])('hydrates the actual RNW description island at width %s without replacing its body', async (width) => {
  const originalObserver = window.IntersectionObserver
  const originalWidth = window.innerWidth
  const originalHeight = window.innerHeight
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
  window.IntersectionObserver = class {
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver
  const html = '<h1 id="authored-heading">Раздел статьи</h1>'
    + '<h2 id="zadzierna"><br></h2><p>Перед подъёмом</p><h2 id="zadzierna">Гора Задзерна</h2>'
    + '<p>Канонический текст статьи.</p>'.repeat(400) + `<script>bad()</script><img src="${PHOTO}" onerror="bad()">`
  const tree = createElement(Provider, { value: { travel: { id: 42 } } },
    createElement(Description, { htmlContent: html, serverSanitized: true, noBox: true, contentLang: 'ru' }))
  const container = document.createElement('div')
  container.innerHTML = serverRender(() => renderToString(tree))
  document.body.appendChild(container)
  const island = container.querySelector('[data-ssr-html-island="description"]')
  expect(island?.getAttribute('lang')).toBe('ru')
  expect(island?.classList.contains('travel-rich-text')).toBe(true)
  expect(island?.classList.contains('travel-rich-text--full-width')).toBe(true)
  const styles = container.querySelector('style[data-travel-description-styles]')?.textContent
  expect(styles).toContain('.travel-rich-text img')
  expect(styles).toContain('object-fit: contain')
  expect(styles).toContain('max-height: 70vh')
  expect(island?.textContent).toContain('Канонический текст статьи.')
  expect(island?.querySelector('script')).toBeNull()
  expect(island?.querySelector('img')?.hasAttribute('onerror')).toBe(false)
  // #3316: серверное тело не запрашивает картинки до LCP-фото первого экрана.
  expect(island?.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/)
  // #3408: остров адресует фото ступенями полного рендера, вьюпорт не читает —
  // разметка одна на всех ширинах, мобильная лестница едет отдельным атрибутом.
  expect(island?.querySelector('img')?.getAttribute('data-deferred-src')).toBe(`${PHOTO}?w=800`)
  expect(island?.querySelector('img')?.getAttribute('data-deferred-srcset')).toBe(DESKTOP_SRCSET)
  expect(island?.querySelector('img')?.getAttribute('data-deferred-srcset-mobile')).toBe(MOBILE_SRCSET)
  expect(island?.querySelectorAll('noscript')).toHaveLength(1)
  expect(island?.querySelector('noscript')?.textContent).toBe(
    `<img src="${PHOTO}?w=800" srcset="${DESKTOP_SRCSET}" sizes="${SIZES}" alt="" width="800" height="450" loading="lazy">`,
  )
  // #3414: резерв места полного рендера — коробку кадра держит он, а не заглушка.
  expect(island?.querySelector('img')?.getAttribute('src')).toContain("viewBox='0 0 800 450'")
  expect(island?.querySelector('img')?.getAttribute('width')).toBe('800')
  expect(island?.querySelector('img')?.getAttribute('height')).toBe('450')
  expect(island?.querySelector('img')?.getAttribute('data-aspect-fallback')).toBe('1')
  expect(island?.querySelector('img')?.getAttribute('style')).toBe('display:block;height:auto;margin:0 auto;aspect-ratio:auto 800/450')
  expect(island?.querySelector('h1')).toBeNull()
  expect(island?.querySelector('h2#authored-heading')?.textContent).toBe('Раздел статьи')
  expect(island?.querySelectorAll('h2#zadzierna')).toHaveLength(1)
  expect(island?.querySelector('h2#zadzierna')?.textContent).toBe('Гора Задзерна')
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) })
    })
    expect(errors).toEqual([])
    expect(container.querySelector('[data-ssr-html-island="description"]')).toBe(island)
    expect(island?.getAttribute('lang')).toBe('ru')
    expect(island?.querySelector('img')?.getAttribute('src')).toBe(`${PHOTO}?w=800`)
    expect(island?.querySelector('img')?.getAttribute('srcset')).toBe(width <= 768 ? MOBILE_SRCSET : DESKTOP_SRCSET)
    expect(island?.querySelector('img')?.getAttribute('sizes')).toBe(SIZES)
    expect(island?.querySelector('img')?.hasAttribute('data-deferred-srcset-mobile')).toBe(false)
    expect(island?.querySelector('img')?.getAttribute('width')).toBe('800')
    expect(island?.querySelector('img')?.getAttribute('style')).toBe('display:block;height:auto;margin:0 auto;aspect-ratio:auto 800/450')
    expect(island?.querySelectorAll('img')).toHaveLength(1)
    expect(island?.querySelectorAll('noscript')).toHaveLength(1)
  } finally {
    await act(async () => root?.unmount())
    container.remove()
    window.IntersectionObserver = originalObserver
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight })
  }
})

it('loads the renderer at the readable server body and keeps its links while loading', async () => {
  const originalObserver = window.IntersectionObserver
  let intersect: ((entries: Array<{ isIntersecting: boolean; intersectionRatio: number }>) => void) | undefined
  const observeOptions = jest.fn()
  window.IntersectionObserver = class {
    constructor(callback: typeof intersect, options: IntersectionObserverInit) {
      intersect = callback
      observeOptions(options)
    }
    observe() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver

  let finishLoading!: () => void
  let loading = true
  const rendererReady = new Promise<void>((resolve) => { finishLoading = resolve })
  renderDeferredBody = () => {
    if (loading) throw rendererReady
    return createElement('div', { 'data-test-renderer': 'loaded' })
  }

  const html = '<p><a href="/travels/example#route">Открыть маршрут</a> <a href="tel:+12025550112"><span>Контакт</span></a></p>'
    + '<p>Канонический текст статьи.</p>'.repeat(400)
  const tree = createElement(Provider, { value: { travel: { id: 42 } } },
    createElement(Description, { htmlContent: html, serverSanitized: true, noBox: true, analyticsTravelId: 42 }))
  const container = document.createElement('div')
  container.innerHTML = serverRender(() => renderToString(tree))
  document.body.appendChild(container)

  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => { root = hydrateRoot(container, tree) })
    expect(observeOptions).toHaveBeenCalledWith({ rootMargin: '0px', threshold: 0 })
    expect(rendererImports).toBe(0)

    await act(async () => {
      intersect?.([{ isIntersecting: true, intersectionRatio: 0.05 }])
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    })
    expect(rendererImports).toBe(1)
    expect(container.querySelector('[data-ssr-html-island="description"] a')?.getAttribute('href'))
      .toBe('/travels/example#route')
    expect(container.querySelector('[data-testid="travel-description-fallback"]')).toBeNull()

    const phoneLink = container.querySelector('a[href^="tel:"]')
    expect(phoneLink).not.toBeNull()
    phoneLink?.addEventListener('click', (event) => event.preventDefault(), { once: true })
    phoneLink?.querySelector('span')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(trackTravelDetailAction).toHaveBeenCalledTimes(1)
    expect(trackTravelDetailAction).toHaveBeenCalledWith(42, 'contact_phone')

    await act(async () => {
      loading = false
      finishLoading()
    })
    expect(container.querySelector('[data-test-renderer="loaded"]')).not.toBeNull()
  } finally {
    await act(async () => root?.unmount())
    container.remove()
    window.IntersectionObserver = originalObserver
  }
})

// #4304: панель чтения вставала над уже нарисованным текстом и опускала его на 70 px.
it.each([
  ['/travels/second-article', true],
  ['/travels/another-article', false],
])('holds the reading bar place from the server body and settles it on %s', async (pathname, shown) => {
  const previousUrl = window.location.href
  window.history.replaceState({}, '', pathname)
  const readingTarget = { articleId: 42, path: '/travels/second-article' }
  const tree = createElement(Provider, { value: { travel: { id: 42 } } },
    createElement(Description, { htmlContent: '<p>Канонический текст статьи.</p>', serverSanitized: true, noBox: true, readingTarget }))
  const container = document.createElement('div')
  container.innerHTML = serverRender(() => renderToString(tree))
  document.body.appendChild(container)
  const find = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  expect(find('article-reading-tools-placeholder')).not.toBeNull()
  expect(find('article-reading-tools')).toBeNull()

  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    await act(async () => { root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) }) })
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })
    expect(errors).toEqual([])
    expect(find('article-reading-tools-placeholder')).toBeNull()
    expect(find('article-reading-tools') !== null).toBe(shown)
  } finally {
    await act(async () => root?.unmount())
    container.remove()
    window.history.replaceState({}, '', previousUrl)
  }
})

it('keeps no reading bar place for an article whose markup has no text (#4304)', () => {
  const html = serverRender(() => renderToString(createElement(Provider, { value: { travel: { id: 42 } } },
    createElement(Description, { htmlContent: '<p><br></p>', serverSanitized: true, noBox: true, readingTarget: { articleId: 42, path: '/travels/second-article' } }))))
  expect(html).toContain('travel-description')
  expect(html).not.toContain('article-reading-tools-placeholder')
})
