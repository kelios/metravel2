// #3408: серверный остров тела статьи адресует первопартийные фото теми же
// ступенями, что полный рендер (`prepareStableContentHtml`), а не оригиналом без
// `w`. Проверяется по живым функциям: построитель, инертный проход, обе
// реализации выпуска и сам полный рендер — без подмены ни одного из них.
import { Platform } from 'react-native'

import { buildArticleBodyIslandImageSources } from '@/components/travel/stableContent/articleBodyImageUrls'
import { buildArticleBodyIslandHtml } from '@/components/travel/stableContent/articleBodyIsland'
import { buildArticleBodyMediaIndex, type ArticleBodyMediaIndex } from '@/components/travel/stableContent/articleBodyMedia'
import { prepareStableContentHtml } from '@/components/travel/stableContent/htmlTransform'
import { projectArticleBodyAddresses } from '@/components/travel/details/travelRouteLoader'
import { toInertHtml } from '@/utils/inertHtml'
import { releaseDeferredRichTextImages } from '@/utils/richTextDeferredImages'
import { buildDeferredRichTextImagesScript } from '@/utils/richTextDeferredImagesShell'
import { isMetravelMediaHostname } from '@/utils/webResourceHints'
import {
  ARTICLE_BODY_ADDRESS_IMAGE_URL,
  ARTICLE_BODY_DESCRIPTION_IMAGE_URL,
  ARTICLE_BODY_LEGACY_UPLOAD_URL,
  PROD_ARTICLE_BODY_GROUP,
} from '@/__tests__/fixtures/prodArticleBodyManifest'
import type { TravelMediaGroup } from '@/types/types'

const MEDIA = buildArticleBodyMediaIndex(PROD_ARTICLE_BODY_GROUP)
// Кадр без манифеста — так выглядит сохранённый адрес, который на проде шёл без `w`.
const STORED_DESCRIPTION_IMAGE = 'https://metravel.by/travel-description-image/7351/description/photo.png.webp'
const EXTERNAL_IMAGE = 'https://example.com/photos/a.jpg'

type ImageAttrs = { src: string | null; srcset: string | null; sizes: string | null }

const withViewport = <T,>(width: number, os: typeof Platform.OS, run: () => T): T => {
  const originalOs = Platform.OS
  const originalWidth = window.innerWidth
  const originalDpr = window.devicePixelRatio
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true })
  Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true })
  try {
    return run()
  } finally {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true })
    Object.defineProperty(window, 'devicePixelRatio', { value: originalDpr, configurable: true })
  }
}

const parse = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}

const attrsOf = (img: Element | null | undefined): ImageAttrs => ({
  src: img?.getAttribute('src') ?? null,
  srcset: img?.getAttribute('srcset') ?? null,
  sizes: img?.getAttribute('sizes') ?? null,
})

// Тот же остров, что строит `TravelDescription` (#4418): адреса ступеней, резерв места и раскладка полного рендера.
const islandOf = (html: string, media: ArticleBodyMediaIndex | null = MEDIA) =>
  buildArticleBodyIslandHtml(html, media)

const island = (src: string, media: ArticleBodyMediaIndex | null = MEDIA) =>
  islandOf(`<p>Текст</p><p><img src="${src}" alt=""></p>`, media)

const fullRender = (src: string, width: number, media: ArticleBodyMediaIndex | null = MEDIA): ImageAttrs =>
  withViewport(width, 'web', () =>
    attrsOf(parse(prepareStableContentHtml(`<p><img src="${src}" alt=""></p>`, {
      serverSanitized: true,
      articleBodyMedia: media,
    })).querySelector('img')),
  )

const releasedByComponent = (src: string, width: number, media: ArticleBodyMediaIndex | null = MEDIA): ImageAttrs =>
  withViewport(width, 'web', () => {
    const root = parse(`<div data-ssr-html-island="description">${island(src, media)}</div>`)
    releaseDeferredRichTextImages(root)
    return attrsOf(root.querySelector('img'))
  })

const releasedByShell = (src: string, width: number, media: ArticleBodyMediaIndex | null = MEDIA): ImageAttrs =>
  withViewport(width, 'web', () => {
    document.documentElement.className = ''
    // Без LCP-картинки первого экрана оболочка выпускает адреса сразу.
    document.body.innerHTML = `<div data-ssr-html-island="description">${island(src, media)}</div>`
    try {
      new Function(buildDeferredRichTextImagesScript())()
      return attrsOf(document.querySelector('[data-ssr-html-island] img'))
    } finally {
      document.body.innerHTML = ''
    }
  })

/** Все сетевые адреса острова, включая отложенные и `noscript`-двойник. */
const islandUrls = (html: string): string[] => {
  const body = new DOMParser().parseFromString(html, 'text/html').body
  return Array.from(body.querySelectorAll('img')).flatMap((img) =>
    ['src', 'srcset', 'data-deferred-src', 'data-deferred-srcset', 'data-deferred-srcset-mobile']
      .map((name) => img.getAttribute(name))
      .filter((value): value is string => Boolean(value) && !String(value).startsWith('data:'))
      .flatMap((value) => value.split(',').map((entry) => entry.trim().split(/\s+/)[0])),
  )
}

const FIRST_PARTY_SOURCES = [
  ['manifest description image', ARTICLE_BODY_DESCRIPTION_IMAGE_URL],
  ['manifest address image (family clamp)', ARTICLE_BODY_ADDRESS_IMAGE_URL],
  ['stored description image without manifest', STORED_DESCRIPTION_IMAGE],
  ['legacy upload (one width, no ladder)', ARTICLE_BODY_LEGACY_UPLOAD_URL],
] as const

describe('server island addresses body photos like the full render (#3408)', () => {
  it.each(FIRST_PARTY_SOURCES)('%s: no first-party address without w, noscript carries the desktop ladder', (_, src) => {
    const html = island(src)
    const urls = islandUrls(html)
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) {
      const parsed = new URL(url)
      expect({ url, firstParty: isMetravelMediaHostname(parsed.hostname), w: parsed.searchParams.get('w') })
        .toEqual({ url, firstParty: true, w: expect.stringMatching(/^\d+$/) })
    }

    const deferred = parse(html).querySelector('img')
    const twin = new DOMParser().parseFromString(html, 'text/html').body.querySelector('noscript img')
    expect(twin?.getAttribute('src')).toBe(deferred?.getAttribute('data-deferred-src'))
    expect(twin?.getAttribute('srcset')).toBe(deferred?.getAttribute('data-deferred-srcset'))
    expect(twin?.getAttribute('sizes')).toBe(deferred?.getAttribute('data-deferred-sizes'))
    expect(twin?.getAttribute('alt')).toBe('')
    // Сеть по-прежнему молчит до выпуска (#3316).
    expect(deferred?.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/)
    expect(deferred?.hasAttribute('srcset')).toBe(false)
  })

  it.each(FIRST_PARTY_SOURCES)('%s: released slot equals the full render on mobile and desktop', (_, src) => {
    for (const width of [390, 768, 1280, 1920]) {
      const expected = fullRender(src, width)
      expect({ width, ...releasedByComponent(src, width) }).toEqual({ width, ...expected })
      expect({ width, ...releasedByShell(src, width) }).toEqual({ width, ...expected })
    }
  })

  it('keeps the mobile ceiling: a phone never gets the desktop 1600 rung', () => {
    const mobile = releasedByComponent(STORED_DESCRIPTION_IMAGE, 390)
    const desktop = releasedByComponent(STORED_DESCRIPTION_IMAGE, 1440)
    expect(mobile.srcset).toContain('w=800 800w')
    expect(mobile.srcset).not.toContain('1600w')
    expect(desktop.srcset).toContain('1600w')
    expect(releasedByShell(STORED_DESCRIPTION_IMAGE, 390).srcset).toBe(mobile.srcset)
  })

  it('a mobile ladder of one manifest rung leaves the phone on src, as the full render does', () => {
    const base = 'https://metravel.by/travel-description-image/9/description/two-rungs.webp'
    const group = {
      gallery: [{
        ...PROD_ARTICLE_BODY_GROUP.gallery![0],
        src: `${base}?w=1600`,
        src_contain: `${base}?w=1600`,
        srcset: `${base}?w=800 800w, ${base}?w=1600 1600w`,
        srcset_contain: `${base}?w=800 800w, ${base}?w=1600 1600w`,
      }],
    } as TravelMediaGroup
    const media = buildArticleBodyMediaIndex(group)
    const mobile = fullRender(base, 390, media)
    expect(mobile).toEqual({ src: `${base}?w=800`, srcset: null, sizes: null })
    expect(parse(island(base, media)).querySelector('img')?.getAttribute('data-deferred-srcset-mobile')).toBe('')
    expect(releasedByComponent(base, 390, media)).toEqual(mobile)
    expect(releasedByShell(base, 390, media)).toEqual(mobile)
    expect(releasedByComponent(base, 1440, media)).toEqual(fullRender(base, 1440, media))
  })

  it('leaves external images as they are', () => {
    const deferred = parse(island(EXTERNAL_IMAGE)).querySelector('img')
    expect(deferred?.getAttribute('data-deferred-src')).toBe(EXTERNAL_IMAGE)
    expect(deferred?.hasAttribute('data-deferred-srcset')).toBe(false)
    expect(deferred?.hasAttribute('data-deferred-srcset-mobile')).toBe(false)
    expect(releasedByComponent(EXTERNAL_IMAGE, 390)).toEqual({ src: EXTERNAL_IMAGE, srcset: null, sizes: null })
  })

  it('builds the same markup on every viewport and platform: hydration has nothing to diff', () => {
    for (const src of [ARTICLE_BODY_DESCRIPTION_IMAGE_URL, STORED_DESCRIPTION_IMAGE]) {
      const reference = island(src)
      for (const width of [0, 390, 1920]) {
        for (const os of ['web', 'ios', 'android'] as const) {
          expect(withViewport(width, os, () => island(src))).toBe(reference)
        }
      }
    }
  })

  it('drops an authored mobile ladder and authored srcset on a first-party photo', () => {
    const html = toInertHtml(
      `<img src="${STORED_DESCRIPTION_IMAGE}" srcset="https://evil.example/x.webp 1w" sizes="1px"`
        + ' data-deferred-srcset-mobile="https://evil.example/m.webp 1w" alt="">'
        + `<img src="${EXTERNAL_IMAGE}" data-deferred-srcset-mobile="https://evil.example/m.webp 1w" alt="">`,
      { deferImages: { sources: (value) => buildArticleBodyIslandImageSources(value, MEDIA) } },
    )
    expect(html).not.toContain('evil.example')
    const [own, external] = Array.from(parse(html).querySelectorAll('img'))
    expect(own.getAttribute('data-deferred-sizes')).toBe('(max-width: 768px) 100vw, (max-width: 1439px) 720px, 920px')
    expect(external.hasAttribute('data-deferred-srcset-mobile')).toBe(false)
  })

  it('a plain deferImages pass keeps the authored addresses (other surfaces)', () => {
    const deferred = parse(toInertHtml(`<img src="${STORED_DESCRIPTION_IMAGE}" alt="">`, { deferImages: true })).querySelector('img')
    expect(deferred?.getAttribute('data-deferred-src')).toBe(STORED_DESCRIPTION_IMAGE)
    expect(deferred?.hasAttribute('data-deferred-srcset-mobile')).toBe(false)
  })
})

describe('authored float photos use their narrative slot (#3438)', () => {
  const raw = (side: string) => `<p class="img-float-${side}"><img src="${STORED_DESCRIPTION_IMAGE}" width="1200" height="1600" alt=""></p><p>Сопровождающий текст</p>`

  it.each(['left', 'right'])('%s: island, shell release and full render share the narrow slot', (side) => {
    const html = raw(side)
    for (const width of [390, 1280, 1440]) {
      const full = withViewport(width, 'web', () => attrsOf(parse(prepareStableContentHtml(html, {
        serverSanitized: true, articleBodyMedia: MEDIA,
      })).querySelector('img')))
      expect(full.sizes).toBe('(max-width: 768px) 100vw, 420px')
      const released = withViewport(width, 'web', () => {
        const root = parse(`<div data-ssr-html-island="description">${islandOf(html)}</div>`)
        releaseDeferredRichTextImages(root)
        return attrsOf(root.querySelector('img'))
      })
      expect(released).toEqual(full)
      const shell = withViewport(width, 'web', () => {
        document.documentElement.className = ''
        document.body.innerHTML = `<div data-ssr-html-island="description">${islandOf(html)}</div>`
        try {
          new Function(buildDeferredRichTextImagesScript())()
          return attrsOf(document.querySelector('[data-ssr-html-island] img'))
        } finally {
          document.body.innerHTML = ''
        }
      })
      expect(shell).toEqual(full)
    }
  })

  it('uses parsed classes, does not leak through siblings or void elements, and keeps wide sources', () => {
    const html = `<div><p class="img-float-left"><br><span><img src="${STORED_DESCRIPTION_IMAGE}" alt=""></span></p>`
      + `<p title="class='img-float-right'"><img src="${STORED_DESCRIPTION_IMAGE}" alt=""></p></div>`
    const imgs = Array.from(parse(islandOf(html)).querySelectorAll('img'))
    expect(imgs[0].getAttribute('data-deferred-sizes')).toBe('(max-width: 768px) 100vw, 420px')
    expect(imgs[1].getAttribute('data-deferred-sizes')).toBe(buildArticleBodyIslandImageSources(STORED_DESCRIPTION_IMAGE, MEDIA)?.sizes)
    expect(imgs[1].getAttribute('data-deferred-src')).toBe(buildArticleBodyIslandImageSources(STORED_DESCRIPTION_IMAGE, MEDIA)?.src)
  })

  it('retains the single-width legacy route without adding a sizes hint', () => {
    const html = `<p class="img-float-right"><img src="${ARTICLE_BODY_LEGACY_UPLOAD_URL}" alt=""></p>`
    const img = parse(islandOf(html)).querySelector('img')
    expect(img?.hasAttribute('data-deferred-sizes')).toBe(false)
    expect(img?.hasAttribute('data-deferred-srcset')).toBe(false)
  })

  it('does not narrow consecutive authored floats that the existing renderer groups', () => {
    const html = `<p class="img-float-left"><img src="${STORED_DESCRIPTION_IMAGE}" width="1200" height="1600" alt=""><br></p>\n`
      + `<p class="img-float-right"><img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" width="1200" height="1600" alt=""></p>`
    const full = withViewport(1440, 'web', () => parse(prepareStableContentHtml(html, {
      serverSanitized: true, articleBodyMedia: MEDIA,
    })))
    expect(full.querySelector('.img-row-2')).not.toBeNull()
    const islandImages = Array.from(parse(islandOf(html)).querySelectorAll('img'))
    const fullImages = Array.from(full.querySelectorAll('img'))
    for (const [index, img] of fullImages.entries()) {
      expect(img.getAttribute('sizes')).toBe(buildArticleBodyIslandImageSources(STORED_DESCRIPTION_IMAGE, MEDIA)?.sizes)
      expect(islandImages[index].getAttribute('data-deferred-sizes')).toBe(img.getAttribute('sizes'))
    }
  })

  it.each(['alone', 'before', 'after'])('keeps multi-photo paragraphs and adjacent floats wide (%s)', (position) => {
    const multiple = `<p class="img-float-left"><img src="${STORED_DESCRIPTION_IMAGE}" width="1200" height="1600" alt=""><br>&nbsp;`
      + `<img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" width="1200" height="1600" alt=""></p>`
    const single = `<p class="img-float-right"><img src="${STORED_DESCRIPTION_IMAGE}" width="1200" height="1600" alt=""></p>`
    const html = position === 'before' ? `${single}\n${multiple}` : position === 'after' ? `${multiple}\n${single}` : multiple
    const full = withViewport(1440, 'web', () => parse(prepareStableContentHtml(html, {
      serverSanitized: true, articleBodyMedia: MEDIA,
    })))
    expect(full.querySelector('.img-row-2, .img-grid')).not.toBeNull()
    const islandImages = Array.from(parse(islandOf(html)).querySelectorAll('img'))
    const fullImages = Array.from(full.querySelectorAll('img'))
    for (const [index, img] of fullImages.entries()) {
      expect(img.getAttribute('sizes')).toBe(buildArticleBodyIslandImageSources(STORED_DESCRIPTION_IMAGE, MEDIA)?.sizes)
      expect(islandImages[index].getAttribute('data-deferred-sizes')).toBe(img.getAttribute('sizes'))
    }
  })

  it('keeps floats narrow when visible content separates image paragraphs', () => {
    const html = `<p class="img-float-left"><img src="${STORED_DESCRIPTION_IMAGE}" alt=""></p>&nbsp;`
      + `<p class="img-float-right"><img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" alt=""></p>`
    const full = withViewport(1440, 'web', () => parse(prepareStableContentHtml(html, {
      serverSanitized: true, articleBodyMedia: MEDIA,
    })))
    expect(full.querySelector('.img-row-2')).toBeNull()
    const islandImages = Array.from(parse(islandOf(html)).querySelectorAll('img'))
    for (const [index, img] of Array.from(full.querySelectorAll('img')).entries()) {
      expect(img.getAttribute('sizes')).toBe('(max-width: 768px) 100vw, 420px')
      expect(islandImages[index].getAttribute('data-deferred-sizes')).toBe(img.getAttribute('sizes'))
    }
  })
})

// #3414: от выпуска адреса до загрузки файла коробку кадра держит только резерв.
// Он обязан совпасть с резервом полного рендера, который подменяет остров.
describe('server island reserves the frame box of the full render (#3414)', () => {
  const SIZED_FILE = 'https://metravel.by/travel-description-image/7351/description/pano-1600x900.webp'
  const BOXES = [
    ['no declared size: fallback reserve', `<img src="${STORED_DESCRIPTION_IMAGE}" alt="">`, { width: '800', height: '450', fallback: true }],
    ['declared portrait', `<img src="${STORED_DESCRIPTION_IMAGE}" width="1200" height="1600" alt="">`, { width: '1200', height: '1600', fallback: false }],
    ['size in the file name', `<img src="${SIZED_FILE}" alt="">`, { width: '1600', height: '900', fallback: false }],
    ['one declared side: still a fallback', `<img src="${STORED_DESCRIPTION_IMAGE}" width="640" alt="">`, { width: '640', height: '450', fallback: true }],
    ['authored style is kept', `<img src="${STORED_DESCRIPTION_IMAGE}" style="border-radius:8px" alt="">`, { width: '800', height: '450', fallback: true }],
    ['authored fallback marker on a declared size', `<img src="${STORED_DESCRIPTION_IMAGE}" data-aspect-fallback="1" width="900" height="600" alt="">`, { width: '900', height: '600', fallback: false }],
    ['external image', `<img src="${EXTERNAL_IMAGE}" alt="">`, { width: '800', height: '450', fallback: true }],
  ] as const

  const boxOf = (img: Element | null | undefined) => ({
    width: img?.getAttribute('width') ?? null,
    height: img?.getAttribute('height') ?? null,
    fallback: img?.getAttribute('data-aspect-fallback') ?? null,
    style: img?.getAttribute('style') ?? null,
  })
  const fullRenderImage = (html: string, width: number) =>
    withViewport(width, 'web', () =>
      parse(prepareStableContentHtml(`<p>${html}</p>`, { serverSanitized: true, articleBodyMedia: MEDIA })).querySelector('img'))
  const mountIsland = (html: string) => parse(`<div data-ssr-html-island="description">${islandOf(`<p>${html}</p>`)}</div>`)

  it.each(BOXES)('%s: same width, height and marker as the full render', (_, html, expected) => {
    const deferred = mountIsland(html).querySelector('img')
    expect(boxOf(deferred)).toMatchObject({
      width: expected.width,
      height: expected.height,
      fallback: expected.fallback ? '1' : null,
    })
    for (const viewport of [390, 1280]) {
      const full = boxOf(fullRenderImage(html, viewport))
      expect({ viewport, ...boxOf(deferred), style: undefined }).toEqual({ viewport, ...full, style: undefined })
      // Запасной резерв уступает пропорции файла через CSS — полный рендер делает
      // то же скриптом после загрузки. Объявленные размеры совпадают дословно.
      const ratio = `aspect-ratio:${expected.width}/${expected.height}`
      expect(full.style).toContain(ratio)
      expect(boxOf(deferred).style).toBe(
        expected.fallback ? full.style?.replace(ratio, `aspect-ratio:auto ${expected.width}/${expected.height}`) : full.style,
      )
    }
  })

  it.each(BOXES)('%s: the placeholder and the noscript twin carry the same box', (_, html, expected) => {
    const markup = islandOf(`<p>${html}</p>`)
    const deferred = parse(markup).querySelector('img')
    expect(deferred?.getAttribute('src')).toBe(
      `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${expected.width} ${expected.height}'%2F%3E`,
    )
    const twin = new DOMParser().parseFromString(markup, 'text/html').body.querySelector('noscript img')
    expect(twin?.getAttribute('width')).toBe(expected.width)
    expect(twin?.getAttribute('height')).toBe(expected.height)
    expect(twin?.getAttribute('loading')).toBe('lazy')
  })

  it('the released photo keeps the box and stays lazy in both release implementations', () => {
    for (const [, html, expected] of BOXES) {
      const before = boxOf(mountIsland(html).querySelector('img'))

      const byComponent = mountIsland(html)
      releaseDeferredRichTextImages(byComponent)
      expect(boxOf(byComponent.querySelector('img'))).toEqual(before)
      expect(byComponent.querySelector('img')?.getAttribute('loading')).toBe('lazy')
      expect(byComponent.querySelector('img')?.getAttribute('src')).not.toMatch(/^data:/)

      document.documentElement.className = ''
      document.body.innerHTML = mountIsland(html).innerHTML
      try {
        new Function(buildDeferredRichTextImagesScript())()
        const released = document.querySelector('[data-ssr-html-island] img')
        expect(boxOf(released)).toEqual(before)
        expect(released?.getAttribute('loading')).toBe('lazy')
        expect(released?.getAttribute('width')).toBe(expected.width)
      } finally {
        document.body.innerHTML = ''
      }
    }
  })

  it('an image the pass does not defer still gets the reserve', () => {
    const img = parse(islandOf('<p><img alt=""></p>')).querySelector('img')
    expect(boxOf(img)).toMatchObject({ width: '800', height: '450', fallback: '1' })
    expect(img?.hasAttribute('src')).toBe(false)
  })

  it('a plain deferImages pass adds no reserve (other surfaces)', () => {
    const img = parse(toInertHtml(`<img src="${STORED_DESCRIPTION_IMAGE}" alt="">`, { deferImages: true })).querySelector('img')
    expect(boxOf(img)).toEqual({ width: null, height: null, fallback: null, style: null })
  })
})

// #3420: манифест тела в данные loader не входил, и остров адресовал кадр своим
// построителем (`…webp?w=480`), а полный рендер — манифестом (`…webp?pv=2&w=480`).
// Прод 14.11.2026: первый кадр статьи 470 качался дважды по разным адресам, а
// остров перерисовывался целиком, когда манифест приходил фоновым запросом.
describe('server article-body island addresses images from the loader projection (#3420)', () => {
  // Адрес ступени — дело бэкенда: версия политики хранения едет в query.
  const versioned = (value: string | null | undefined) =>
    typeof value === 'string' ? value.replace(/\?w=/g, '?pv=2&w=') : value
  const VERSIONED_GROUP: TravelMediaGroup = {
    gallery: (PROD_ARTICLE_BODY_GROUP.gallery ?? []).map((item) => ({
      ...item,
      src: versioned(item.src),
      srcset: versioned(item.srcset),
      srcset_contain: versioned(item.srcset_contain),
    })),
  }
  const FULL = buildArticleBodyMediaIndex(VERSIONED_GROUP)
  const LOADER = buildArticleBodyMediaIndex(projectArticleBodyAddresses(VERSIONED_GROUP))
  const SOURCES = [ARTICLE_BODY_DESCRIPTION_IMAGE_URL, ARTICLE_BODY_ADDRESS_IMAGE_URL, ARTICLE_BODY_LEGACY_UPLOAD_URL]

  it('the fixture reproduces the production address split', () => {
    expect(island(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, FULL)).toContain('pv=2&amp;w=480')
    expect(island(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, null)).not.toContain('pv=2')
  })

  it.each(SOURCES)('island markup does not change when the full manifest arrives: %s', (src) => {
    expect(island(src, LOADER)).toBe(island(src, FULL))
  })

  it.each([390, 768, 1280, 1920])('island and full render request one address per frame at %dpx', (width) => {
    for (const src of SOURCES) {
      const expected = fullRender(src, width, FULL)
      expect(releasedByComponent(src, width, LOADER)).toEqual(expected)
      expect(releasedByShell(src, width, LOADER)).toEqual(expected)
    }
  })

  it('carries addresses without invalid or missing geometry, colours or variants', () => {
    const projected = projectArticleBodyAddresses(VERSIONED_GROUP)
    const frames = projected?.gallery ?? []
    // Кадр `uploads/**` ступеней не имеет: остров адресует его своим построителем.
    expect(frames).toHaveLength((VERSIONED_GROUP.gallery ?? []).filter((item) => item.srcset).length)
    for (const frame of frames) {
      expect(Object.keys(frame).sort()).toEqual(['id', 'src', 'srcset'])
    }
    expect(JSON.stringify(projected).length).toBeLessThan(JSON.stringify(VERSIONED_GROUP).length / 2)
    expect(projectArticleBodyAddresses(null)).toBeNull()
    expect(projectArticleBodyAddresses({ gallery: [{ id: 1, src: 'https://metravel.by/uploads/a.jpg', srcset: null }] })).toBeNull()
  })
})

describe('#4310: matched first-party body photos reserve the verified box from first paint', () => {
  const group: TravelMediaGroup = {
    gallery: (PROD_ARTICLE_BODY_GROUP.gallery ?? []).map((item, index) =>
      index === 0 ? { ...item, width: 768, height: 1024 } : item),
  }
  const projection = projectArticleBodyAddresses(group)
  const loader = buildArticleBodyMediaIndex(projection)
  const full = buildArticleBodyMediaIndex(group)
  const source = `<p><img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" alt="Authored"></p>`
  const prepare = (html: string, media: ArticleBodyMediaIndex | null, os: typeof Platform.OS = 'web') =>
    withViewport(390, os, () => parse(prepareStableContentHtml(html, { serverSanitized: true, articleBodyMedia: media })))
  const dimensions = (root: ParentNode) => {
    const img = root.querySelector('img')
    return [img?.getAttribute('width'), img?.getAttribute('height'), img?.getAttribute('data-aspect-fallback')]
  }

  it('projects only the valid pair in addition to the existing SSR address fields', () => {
    expect(projection?.gallery?.[0]).toMatchObject({ width: 768, height: 1024 })
    expect(Object.keys(projection?.gallery?.[0] ?? {}).sort()).toEqual(['height', 'id', 'src', 'srcset', 'width'])
    const bad = projectArticleBodyAddresses({ gallery: [{ ...group.gallery![0], width: 0 }] })
    expect(bad?.gallery?.[0]).not.toHaveProperty('height')
    expect(bad?.gallery?.[0]).not.toHaveProperty('width')
  })

  it('matches loader, full manifest, native fallback and no-JS without changing grouping or URLs', () => {
    const markup = islandOf(source, loader)
    expect(markup).toBe(islandOf(source, full))
    const pending = parse(markup)
    const resolved = prepare(source, full)
    expect(dimensions(pending)).toEqual(['768', '1024', null])
    expect(dimensions(resolved)).toEqual(dimensions(pending))
    expect(pending.querySelector('img')?.getAttribute('style')).toContain('aspect-ratio:768/1024')
    expect(resolved.querySelector('img')?.getAttribute('style')).toContain('aspect-ratio:768/1024')
    expect(resolved.querySelector('img')?.getAttribute('style')).not.toContain('800/450')
    expect(resolved.innerHTML).not.toContain('data-article-body-intrinsic-reserve')
    expect(resolved.querySelector('.rich-image-frame')?.getAttribute('style')).toContain('--travel-rich-image-aspect:768/1024')
    expect(resolved.querySelector('.rich-image-frame')?.className).toBe(prepare(source, MEDIA).querySelector('.rich-image-frame')?.className)
    expect(resolved.querySelector('img')?.getAttribute('alt')).toBe('Authored')
    // Compare each lane to its pre-dimensions baseline and to the other lane
    // at the same width: releasing with jsdom's default viewport selects the
    // desktop srcset even though the full-render fixture above is mobile.
    const baselineLoader = buildArticleBodyMediaIndex(projectArticleBodyAddresses(PROD_ARTICLE_BODY_GROUP))
    for (const width of [390, 1280]) {
      const expected = fullRender(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, width, MEDIA)
      const serverBefore = releasedByComponent(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, width, baselineLoader)
      const serverAfter = releasedByComponent(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, width, loader)
      expect(serverAfter).toEqual(serverBefore)
      expect(fullRender(ARTICLE_BODY_DESCRIPTION_IMAGE_URL, width, full)).toEqual(expected)
      expect(serverAfter).toEqual(expected)
    }
    const twin = new DOMParser().parseFromString(markup, 'text/html').body.querySelector('noscript')
    expect(twin && dimensions(twin)).toEqual(['768', '1024', null])
    expect(dimensions(prepare(source, full, 'android'))).toEqual(['800', '450', '1'])
  })

  it.each([
    ['author pair', `<p><img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" width="640" height="360"></p>`, ['640', '360', null]],
    ['partial authored dimension', `<p><img src="${ARTICLE_BODY_DESCRIPTION_IMAGE_URL}" width="640"></p>`, ['640', '450', '1']],
    ['other host with the same path', source.replace('metravel.by', 'example.com'), ['800', '450', '1']],
    ['potentially cropped request', source.replace('.jpg.webp', '.jpg.webp?fit=crop'), ['800', '450', '1']],
    ['art-directed picture', `<picture><source media="(max-width: 400px)" srcset="${EXTERNAL_IMAGE}">${source.replace(/<\/?p>/g, '')}</picture>`, ['800', '450', '1']],
  ] as const)('leaves %s untouched in both paths', (_, html, expected) => {
    expect(dimensions(parse(islandOf(html, loader)))).toEqual(expected)
    expect(dimensions(prepare(html, full))).toEqual(expected)
  })

  it('does not trust competing frame dimensions for one exact path', () => {
    const gallery = group.gallery!
    const media = buildArticleBodyMediaIndex({ gallery: [...gallery, { ...gallery[0], id: 3141, width: 400, height: 400 }] })
    expect(dimensions(parse(islandOf(source, media)))).toEqual(['800', '450', '1'])
    expect(dimensions(prepare(source, media))).toEqual(['800', '450', '1'])
  })
})
