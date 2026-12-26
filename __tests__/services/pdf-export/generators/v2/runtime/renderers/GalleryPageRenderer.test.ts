import { RuntimeGalleryRenderer } from '@/services/pdf-export/generators/v2/runtime/renderers/GalleryPageRenderer'
import { getThemeConfig } from '@/services/pdf-export/themes/PdfThemeConfig'
import { buildTravelMeta } from '@/services/pdf-export/generators/v2/runtime/bookData'
import { buildSafeImageUrl } from '@/services/pdf-export/utils/htmlUtils'

const URL1 = 'https://metravel.by/gallery/photo-1.jpg'
const URL2 = 'https://metravel.by/gallery/photo-2.jpg'

function makeRenderer(aspects?: Record<string, number>, settings?: any) {
  const renderer = new RuntimeGalleryRenderer({ theme: getThemeConfig('minimal'), settings })
  // Карта пропорций в проде заполняется по УЖЕ преобразованному URL
  // (`EnhancedPdfGeneratorBase.preloadGalleryImageAspects`), и рендерер ищет по нему же.
  // Ключуем так же, иначе тест молча свалится на fallback-пропорцию 4/3.
  // #1163 это и вскрыл: первопартийный URL перестал совпадать сам с собой, получив `?w=`.
  if (aspects) {
    renderer.setImageAspects(
      new Map(Object.entries(aspects).map(([url, aspect]) => [buildSafeImageUrl(url) ?? url, aspect])),
    )
  }
  return renderer
}

function renderPage(renderer: RuntimeGalleryRenderer, gallery: Array<{ url: string; caption?: string }>) {
  const pages = renderer.renderPages({ id: 1, name: 'Trip', gallery } as any, 5)
  expect(pages.length).toBeGreaterThan(0)
  return pages[0]
}

describe('RuntimeGalleryRenderer', () => {
  it('строит бокс фото по замеренному aspect-ratio (без фиксированной высоты-letterbox)', () => {
    const renderer = makeRenderer({ [URL1]: 2 })
    const page = renderPage(renderer, [{ url: URL1 }])

    const width = parseFloat(page.match(/width: (\d+\.\d{2})mm; flex: 0 0 auto/)![1])
    const height = parseFloat(page.match(/height: (\d+\.\d{2})mm;/)![1])
    expect(width / height).toBeCloseTo(2, 1)
  })

  it('два landscape-фото раскладывает в два ряда во всю ширину, а не в узкие колонки', () => {
    const renderer = makeRenderer({ [URL1]: 1.5, [URL2]: 1.5 })
    const page = renderPage(renderer, [{ url: URL1 }, { url: URL2 }])

    const rowCount = (page.match(/gallery-justified-row/g) || []).length
    expect(rowCount).toBe(2)
    // высота ряда крупная (страница делится между двумя рядами), не 51мм узкой колонки
    const heights = [...page.matchAll(/height: (\d+\.\d{2})mm;/g)].map((m) => parseFloat(m[1]))
    expect(Math.max(...heights)).toBeGreaterThan(70)
  })

  it('два portrait-фото ставит рядом в один ряд', () => {
    const renderer = makeRenderer({ [URL1]: 0.66, [URL2]: 0.66 })
    const page = renderPage(renderer, [{ url: URL1 }, { url: URL2 }])

    const rowCount = (page.match(/gallery-justified-row/g) || []).length
    expect(rowCount).toBe(1)
  })

  it('выводит подпись под фото (экранированную), без подписи figcaption нет', () => {
    const renderer = makeRenderer({ [URL1]: 1.5, [URL2]: 1.5 })
    const page = renderPage(renderer, [{ url: URL1, caption: 'Закат & <море>' }, { url: URL2 }])

    expect(page).toContain('Закат &amp; &lt;море&gt;')
    expect((page.match(/<figcaption/g) || []).length).toBe(1)
  })

  it('не выводит подписи при showCaptions: false', () => {
    const renderer = makeRenderer({ [URL1]: 1.5 }, { showCaptions: false })
    const page = renderPage(renderer, [{ url: URL1, caption: 'Подпись' }])

    expect(page).not.toContain('<figcaption')
    expect(page).not.toContain('Подпись')
  })

  it('без замеренных пропорций рендерит contain-фото с shared-source blur-фоном', () => {
    const renderer = makeRenderer()
    const page = renderPage(renderer, [{ url: URL1 }])

    expect(page).toContain('object-fit: contain')
    expect(page).toContain('blur(28px)')
  })

  it('polaroid-пресет показывает реальную подпись вместо «Фото N»', () => {
    const renderer = makeRenderer(undefined, { galleryLayout: 'polaroid' })
    const page = renderPage(renderer, [{ url: URL1, caption: 'Нормандия' }])

    expect(page).toContain('Нормандия')
  })

  it('keeps the second Polaroid row and every caption inside one A4 page (#5405)', () => {
    const photos = [
      { url: 'https://metravel.by/gallery/polaroid-1.jpg', caption: '02 Łąka i śnieg', aspect: 1.4 },
      { url: 'https://metravel.by/gallery/polaroid-2.jpg', caption: 'Доўгі беларускі подпіс каля возера', aspect: 0.72 },
      { url: 'https://metravel.by/gallery/polaroid-3.jpg', caption: 'Довгий український підпис біля стежки', aspect: 1.8 },
      { url: 'https://metravel.by/gallery/polaroid-4.jpg', caption: 'A longer English caption of the lakeshore path', aspect: 0.66 },
    ]
    const renderer = makeRenderer(
      Object.fromEntries(photos.map((photo) => [photo.url, photo.aspect])),
      { galleryLayout: 'polaroid', showCaptions: true, captionPosition: 'bottom' },
    )
    const pages = renderer.renderPages({ id: 1, name: 'Trip', gallery: photos } as any, 5)
    const availableMm = 285 - 25 * 2 - 14 - 16 - 4
    const contentWidthMm = 210 - 25 * 2

    expect(pages).toHaveLength(1)
    const page = pages[0]
    photos.forEach((photo, index) => {
      expect(page.indexOf(photo.url)).toBeGreaterThan(-1)
      if (index > 0) expect(page.indexOf(photos[index - 1].url)).toBeLessThan(page.indexOf(photo.url))
      expect(page).toContain(photo.caption)
    })
    expect(page).toContain('object-fit: contain')
    expect(page).toContain('rotate(-2.5deg)')
    // Fixed flex basis: actual portrait/landscape image intrinsic sizing must
    // not expand the normal full-sheet grid beyond the planned height.
    expect((page.match(/flex: 0 0 auto; min-height: 0;/g) || [])).toHaveLength(4)
    expect(page).not.toContain('overflow: hidden; flex: 1;')
    const imageHeights = [...page.matchAll(/width: 100%; height: ([0-9.]+)mm/g)].map((match) => Number(match[1]))
    const captionHeights = [...page.matchAll(/height: ([0-9.]+)mm;\n\s*display: flex;/g)].map((match) => Number(match[1]))
    expect(imageHeights).toHaveLength(4)
    expect(captionHeights).toHaveLength(4)
    const rows = 2
    const gapMm = 6
    const columnWidth = (contentWidthMm - gapMm) / 2
    const card = 1.5 + imageHeights[0] + Math.max(...captionHeights)
    const radians = (2.5 * Math.PI) / 180
    const rowMm = card * Math.cos(radians) + columnWidth * Math.sin(radians)
    expect(rows * rowMm + gapMm).toBeLessThanOrEqual(availableMm + 0.2)
    expect(imageHeights[0]).toBeLessThan(97)
  })

  it('keeps author captions readable in a dense 12-photo grid (#5404)', () => {
    const captions = [
      '01',
      '02 Łąka i śnieg',
      '03',
      '',
      '05 Длинная русская подпись у кромки озера и тропы',
      '06 Доўгі беларускі подпіс каля возера',
      '07 Довгий український підпис біля стежки',
      '08 Długi polski podpis przy brzegu jeziora',
      '09 A long English caption of the lakeshore path in the dense grid',
      '10 short',
      '',
      '12 край',
    ]
    const aspects = [1.6, 0.62, 1.3, 0.48, 1.9, 0.7, 1.15, 0.55, 1.45, 0.8, 1.7, 0.66]
    const gallery = captions.map((caption, index) => ({
      url: `https://metravel.by/gallery/grid-${index + 1}.jpg`,
      caption,
    }))
    const settings = {
      galleryLayout: 'grid' as const,
      galleryPhotosPerPage: 12,
      showCaptions: true,
      captionPosition: 'bottom' as const,
    }
    const renderer = makeRenderer(Object.fromEntries(gallery.map((photo, index) => [photo.url, aspects[index]])), settings)
    const pages = renderer.renderPages({ id: 1, name: 'Trip', gallery } as any, 4)
    const html = pages.join('\n')
    const visible = ['02 Łąka i śnieg', '05 Длинная русская подпись у кромки озера и тропы', '06 Доўгі беларускі подпіс каля возера', '07 Довгий український підпис біля стежки', '08 Długi polski podpis przy brzegu jeziora', '09 A long English caption of the lakeshore path in the dense grid', '12 край']
    for (const caption of visible) expect(html).toContain(caption)
    expect(html).toContain('class="gallery-caption-full"')
    expect(html).not.toMatch(/gallery-caption-full"[^>]*overflow:\s*hidden/)
    const widths = [...html.matchAll(/width: (\d+\.\d{2})mm; flex: 0 0 auto/g)].map((match) => Number(match[1]))
    expect(widths.length).toBeGreaterThan(0)
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(36)
    gallery.forEach((photo, index) => {
      if (index > 0) expect(html.indexOf(gallery[index - 1].url)).toBeLessThan(html.indexOf(photo.url))
    })
    expect(pages.length).toBe(renderer.captionAwareGalleryPageCount({ id: 1, name: 'Trip', gallery } as any))
    const noneSettings = { ...settings, captionPosition: 'none' as const, includeGallery: true, includeToc: true, includeMap: false }
    const noneRenderer = makeRenderer(Object.fromEntries(gallery.map((photo, index) => [photo.url, aspects[index]])), noneSettings)
    const trip = { id: 1, name: 'Trip', gallery } as any
    const nextTrip = { id: 2, name: 'Next trip' } as any
    const nonePages = noneRenderer.renderPages(trip, 4)
    expect(nonePages).toHaveLength(pages.length)
    expect(nonePages.length).toBeGreaterThan(1)
    expect(noneRenderer.captionAwareGalleryPageCount(trip)).toBe(nonePages.length)
    const toc = buildTravelMeta({
      travels: [trip, nextTrip], settings: noneSettings as any,
      getGalleryPhotosPerPage: () => 12,
      countGalleryPages: travel => noneRenderer.captionAwareGalleryPageCount(travel),
    })
    expect(toc[1].startPage).toBe(toc[0].startPage + 2 + nonePages.length)

    const hidden = makeRenderer(Object.fromEntries(gallery.map((photo, index) => [photo.url, aspects[index]])), { ...settings, showCaptions: false })
    const hiddenHtml = hidden.renderPages({ id: 1, name: 'Trip', gallery } as any, 4).join('\n')
    expect(hiddenHtml).not.toContain('gallery-caption-full')
    expect(hiddenHtml).not.toContain('02 Łąka i śnieg')
    expect(hidden.captionAwareGalleryPageCount({ id: 1, name: 'Trip', gallery } as any)).toBeNull()
  })

  it('uses the exact planned full-width caption for a 500-character narrow portrait (#5404)', () => {
    const caption = 'W'.repeat(500)
    const travel = { id: 1, name: 'Trip', gallery: [{ url: URL1, caption }] } as any
    const renderer = makeRenderer({ [URL1]: 0.3 }, { galleryLayout: 'grid', galleryPhotosPerPage: 12, showCaptions: true, captionPosition: 'bottom' })
    const pages = renderer.renderPages(travel, 4)
    expect(pages).toHaveLength(1)
    const page = pages[0]
    expect(page).toContain('width: 160.00mm; flex: 0 0 auto')
    const photo = page.match(/width: (\d+\.\d+)mm; margin: 0 auto;\s*height: (\d+\.\d+)mm;/)!
    const captionHeight = Number(page.match(/gallery-caption-full" style="\s*min-height: ([0-9.]+)mm/)![1])
    expect(Number(photo[1]) / Number(photo[2])).toBeCloseTo(0.3, 2)
    expect(Number(photo[2])).toBeGreaterThan(24)
    expect(Number(photo[2]) + captionHeight + 1.6).toBeLessThanOrEqual(201.02)
    expect(page).toMatch(new RegExp(`<figcaption class="gallery-caption-full"[^>]*>${caption}</figcaption>`))
    expect(renderer.captionAwareGalleryPageCount(travel)).toBe(pages.length)
  })

  it('paginates five long-caption Polaroids instead of emitting 0mm images (#5405)', () => {
    const gallery = Array.from({ length: 5 }, (_, i) => ({
      url: `https://metravel.by/gallery/long-polaroid-${i + 1}.jpg`, caption: `${i + 1}:` + 'W'.repeat(498),
    }))
    const settings = { galleryLayout: 'polaroid', galleryPhotosPerPage: 5, showCaptions: true, captionPosition: 'bottom' }
    const renderer = makeRenderer(undefined, settings)
    const travel = { id: 1, name: 'Trip', gallery } as any
    const pages = renderer.renderPages(travel, 9)
    const html = pages.join('\n')
    expect(pages.length).toBeGreaterThan(1)
    expect(renderer.captionAwareGalleryPageCount(travel)).toBe(pages.length)
    gallery.forEach((photo, i) => {
      expect(html).toContain(photo.url)
      expect(html).toContain(`>${photo.caption}</span>`)
      if (i > 0) expect(html.indexOf(gallery[i - 1].url)).toBeLessThan(html.indexOf(photo.url))
    })
    const heights = [...html.matchAll(/width: 100%; height: ([0-9.]+)mm/g)].map((match) => Number(match[1]))
    expect(heights).toHaveLength(5)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(24)
    for (const page of pages) {
      const columns = Number(page.match(/grid-template-columns: repeat\((\d+), 1fr\)/)![1])
      const images = [...page.matchAll(/width: 100%; height: ([0-9.]+)mm/g)].map((match) => Number(match[1]))
      const captions = [...page.matchAll(/height: ([0-9.]+)mm;\n\s*display: flex;/g)].map((match) => Number(match[1]))
      const rows = Math.ceil(images.length / columns)
      const rotation = (2.5 * Math.PI) / 180
      const row = (1.5 + Math.max(...images) + Math.max(...captions)) * Math.cos(rotation)
        + ((160 - 6 * (columns - 1)) / columns) * Math.sin(rotation)
      expect(rows * row + 6 * (rows - 1)).toBeLessThanOrEqual(201.1)
    }
  })

  it('keeps bounded worker Polaroid candidate frames positive for physical subdivision', () => {
    const gallery = Array.from({ length: 5 }, (_, i) => ({
      url: `https://metravel.by/gallery/long-worker-${i + 1}.jpg`, caption: `${i + 1}:` + 'W'.repeat(498),
    }))
    const renderer = makeRenderer(undefined, { galleryLayout: 'polaroid', galleryPhotosPerPage: 5, showCaptions: true, captionPosition: 'bottom' })
    const pages = renderer.renderPages({ id: 1, name: 'Trip', gallery } as any, 9,
      { startIndex: 7, totalPhotos: 20, captionPolicy: 'inline' })
    // Keep the worker's one-source candidate intact; the physical measurer and
    // existing subdivision protocol own source-to-page mapping.
    expect(pages).toHaveLength(1)
    const heights = [...pages[0].matchAll(/width: 100%; height: ([0-9.]+)mm/g)].map((match) => Number(match[1]))
    expect(heights).toHaveLength(5)
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(24)
    gallery.forEach((photo, i) => {
      expect(pages[0]).toContain(photo.caption)
      expect(pages[0]).toContain(`data-photo-ordinal="${8 + i}"`)
    })
  })

  it('does not reflow collage while fitting Polaroid (#5405)', () => {
    const gallery = [URL1, URL2, 'https://metravel.by/gallery/photo-3.jpg', 'https://metravel.by/gallery/photo-4.jpg']
      .map((url) => ({ url, caption: 'Кадр' }))
    const page = renderPage(makeRenderer(undefined, { galleryLayout: 'collage' }), gallery)
    expect(page).toContain('height: 97mm')
    expect(page).toContain('height: 200mm')
    expect(page).not.toContain('rotate(-2.5deg)')
  })

  it.each(['grid', 'collage', 'polaroid', 'slideshow'])('worker %s retains complete captions and pinned photo ordinals', (galleryLayout) => {
    const caption = 'FULL_CAPTION '.repeat(38).padEnd(500, 'x')
    const renderer = makeRenderer(undefined, { galleryLayout, galleryPhotosPerPage: 0, galleryColumns: 4, showCaptions: true, captionPosition: 'bottom' })
    const [html] = renderer.renderPages({ id: 1, name: 'Trip', gallery: [{ url: URL1, caption }] }, 10,
      { startIndex: 7, totalPhotos: 20, captionPolicy: 'inline' })
    expect(html).toContain(caption)
    expect(html).toContain('data-photo-ordinal="8"')
    expect(html).toContain('height: auto; overflow: visible; overflow-wrap: anywhere')
    expect(html).toContain('>8</span>')
  })

  it('worker detached captions retain the selected image layout and legacy calls reset the optional context', () => {
    const renderer = makeRenderer(undefined, { galleryLayout: 'collage', showCaptions: true, captionPosition: 'bottom' })
    const travel = { id: 1, name: 'Trip', gallery: [{ url: URL1, caption: 'AUTHORED_CAPTION' }] }
    const [detached] = renderer.renderPages(travel, 2, { startIndex: 3, totalPhotos: 9, captionPolicy: 'detached' })
    expect(detached).not.toContain('AUTHORED_CAPTION')
    expect(detached).toContain('gallery-photo-frame')
    expect(detached).toContain('>4</span>')
    const [legacy] = renderer.renderPages(travel, 2)
    expect(legacy).not.toContain('book-gallery-caption')
    expect(legacy).toContain('>1</span>')
  })
})
