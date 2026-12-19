/**
 * #1873: обложку соцпревью на travel-странице объявляли ТРИ независимых писателя —
 * SSG (статический генератор, снят в #2766 вместе со статическим конвейером:
 * тело статьи теперь рендерит SSR loader), этот preload-скрипт и Helmet, — и правило
 * адреса у них разъезжалось. SSG уводил кадр на кэшируемый `/media-resize/legacy/…?w=`
 * (#1872), а скрипт тут же перебивал его «голым» ownership-адресом: мастер с
 * `no-store`, 0.4–1 МБ на каждый обход краулера (регресс #1221 в рантайме).
 *
 * Скрипт шипится сырым файлом из `public/` и импортов не имеет — правило в нём
 * КОПИЯ. Здесь она сверяется с TS-источником `normalizeOgImageUrl` (`utils/seo.ts`)
 * посимвольно, тем же приёмом, что `scripts/lib/readerMediaUrl.js` (#1854/#1868):
 * разойдись копия хоть на одном классе адресов — тест краснеет.
 */
import fs from 'fs'
import path from 'path'
import vm from 'vm'

import {
  DERIVATIVE_WIDTHS_BY_ROUTE,
  socialPreviewWidthForRoute,
} from '@/constants/imageContract'
import { DEFAULT_OG_IMAGE_PATH, normalizeOgImageUrl } from '@/utils/seo'
import { readTravelArticleDates } from '@/utils/travelContentUpdatedAt'

import { getTravelDetailsSeoMetadata } from '@/components/travel/details/hooks/travelDetailsContainerViewModel'

const SITE = 'https://metravel.by'

type MetaElement = { attrs: Record<string, string>; textContent?: string }

/** Голова страницы, собранная из вызовов скрипта: селектор писателя → его content. */
type ScriptHead = {
  meta: (selectorAttr: string, selectorValue: string) => string | undefined
  jsonLd: (id: string) => Record<string, unknown> | undefined
  preloadHrefs: () => string[]
}

function runPreloadScript(travelPayload: Record<string, unknown>): ScriptHead {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'public/travel-hero-preload-v2.js'),
    'utf8',
  )

  const created: MetaElement[] = []

  class AbortControllerMock {
    signal = { aborted: false }
    abort() {
      this.signal.aborted = true
    }
  }

  const context: Record<string, unknown> = {
    window: {
      location: {
        hostname: 'metravel.by',
        origin: SITE,
        pathname: '/travels/hala-krupowa',
      },
      __METRAVEL_API_URL__: SITE,
      AbortController: AbortControllerMock,
      innerWidth: 1280,
      devicePixelRatio: 1,
      matchMedia: () => ({ matches: false }),
      setTimeout,
      clearTimeout,
    },
    document: {
      head: { appendChild: () => undefined },
      body: { appendChild: () => undefined },
      documentElement: { clientWidth: 1280 },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: () => {
        const element: MetaElement = {
          attrs: {},
          setAttribute(this: MetaElement, key: string, value: string) {
            this.attrs[key] = value
          },
        } as unknown as MetaElement
        created.push(element)
        return element
      },
      addEventListener: () => undefined,
    },
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(travelPayload) }),
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    AbortController: AbortControllerMock,
    console: { error: () => undefined, warn: () => undefined, log: () => undefined },
  }

  vm.runInNewContext(source, context)

  return {
    meta: (selectorAttr, selectorValue) =>
      created.find((element) => element.attrs[selectorAttr] === selectorValue)?.attrs.content,
    jsonLd: (id) => {
      const script = created.find(
        (element) => (element as unknown as { id?: string }).id === id,
      ) as unknown as { textContent?: string } | undefined
      return script?.textContent ? JSON.parse(script.textContent) : undefined
    },
    // Скрипт ставит `rel`/`href` СВОЙСТВАМИ, а `imagesrcset` и `data-*` — через
    // `setAttribute`, поэтому читаем оба места: иначе из проверки тихо выпадают
    // все кандидаты srcset и остаётся один href самой широкой ступени.
    preloadHrefs: () =>
      created
        .filter((element) => (element as unknown as { rel?: string }).rel === 'preload')
        .flatMap((element) => {
          const link = element as unknown as { href?: string }
          const srcSet = element.attrs.imagesrcset || ''
          return [
            link.href,
            ...srcSet
              .split(',')
              .map((part) => part.trim().split(' ')[0])
              .filter(Boolean),
          ]
        })
        .filter((value): value is string => Boolean(value)),
  }
}

describe('separate travel SEO title before and after hydration (#4226)', () => {
  const name = 'Озеро Глубокое'
  const slug = 'ozero-glubokoe'
  it.each([
    ['  Озеро Глубокое: «к берегу» & <озеро>  ', 'Озеро Глубокое: «к берегу» & <озеро>'],
    ['😀'.repeat(70), '😀'.repeat(70)],
    ['😀'.repeat(71), '😀'.repeat(69) + '…'],
    ['  ', 'Озеро Глубокое | MeTravel'],
    [42, 'Озеро Глубокое | MeTravel'],
  ])('uses the same plain title for precrawler metadata and hydrated runtime (%p)', async (seo_title, expected) => {
    const route = { id: 169, name, slug, seo_title }
    const head = runPreloadScript(route)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(head.meta('property', 'og:title')).toBe(expected)
    expect(head.meta('name', 'twitter:title')).toBe(expected)
    expect(getTravelDetailsSeoMetadata(route, slug).readyTitle).toBe(expected)
    expect(head.jsonLd('travel-article-jsonld')?.headline).toBe(name)
  })
})

/** Один прогон скрипта на вход: обложка приходит первым кадром галереи. */
async function socialPreviewFromScript(galleryUrl: string): Promise<ScriptHead> {
  const head = runPreloadScript({
    name: 'Хала Крупова',
    description: 'Поход',
    gallery: [{ url: galleryUrl }],
  })
  // Патч меты живёт в цепочке `.then` над fetch — ждём её стока.
  await new Promise((resolve) => setTimeout(resolve, 0))
  return head
}

/**
 * По одному входу на ветку правила: обе ветки переписывания, оба способа его не
 * получить и оба класса «не наш адрес». Набор ломается, если копия сузится хоть
 * на одном классе, — ровно так разъехались три копии до общего модуля (#1854).
 */
const SOCIAL_PREVIEW_INPUTS: readonly string[] = [
  // Conversion-ключ за каждым family-роутом, который знает переписывание фронта.
  `${SITE}/gallery/3860/conversions/HcQK2WZBkjkvHnupzbuIPA9ulGbifqOiIvgmkOlG-detail_hd.jpg`,
  `${SITE}/travel-image/682/conversions/10f0a8f2.webp`,
  `${SITE}/travel-description-image/12/conversions/x.WEBP`,
  `${SITE}/address-image/15601/conversions/ee55dead.webp`,
  // Ключ не перекодируется ни одной из сторон — иначе адреса разъехались бы на пробеле.
  `${SITE}/travel-image/682/conversions/a%20b.webp`,
  // `uploads/**` за family-роутом: собственный legacy-роут, ступени у класса нет.
  `${SITE}/gallery/uploads/1614096729IMG_6960.JPG`,
  // Плоский корень — большинство обложек каталога: ступень есть, legacy-роута нет.
  `${SITE}/gallery/613eb392.jpg.webp`,
  `${SITE}/gallery/3994/gallery/plain.jpg`,
  // Роут, которого переписывание фронта не знает: ступень есть, адрес прежний.
  `${SITE}/quest-cover/9/conversions/x.webp`,
  // Классы, которых legacy-роут не обслуживает.
  `${SITE}/gallery/682/responsive-images/x.webp`,
  `${SITE}/gallery/682/conversions/deep/conversions/x.webp`,
  `${SITE}/gallery/1/conversions/notes.pdf`,
  // Не наш адрес: чужой хост, прямая ссылка в бакет, обёртка weserv.
  'https://example.com/gallery/1/conversions/y.jpg',
  'https://metravelprod.s3.eu-north-1.amazonaws.com/uploads/1614096729IMG_6960.JPG',
  `https://images.weserv.nl/?url=${SITE}/gallery/3860/conversions/x-detail_hd.jpg`,
  // Формы адреса, которые приходят от API наравне с абсолютной.
  '/gallery/3860/conversions/x-detail_hd.jpg',
  `http://metravel.by/gallery/abc.webp`,
  // Статика вне семейств: ни ступени, ни роута.
  `${SITE}/og-default.png`,
]

describe('preload-скрипт даёт тот же адрес соцпревью, что и utils/seo.ts (#1873)', () => {
  const previousSiteUrl = process.env.EXPO_PUBLIC_SITE_URL

  beforeAll(() => {
    process.env.EXPO_PUBLIC_SITE_URL = SITE
  })

  afterAll(() => {
    process.env.EXPO_PUBLIC_SITE_URL = previousSiteUrl
  })

  it.each(SOCIAL_PREVIEW_INPUTS)('совпадает с normalizeOgImageUrl: %s', async (input) => {
    const head = await socialPreviewFromScript(input)
    expect(head.meta('property', 'og:image')).toBe(normalizeOgImageUrl(input))
  })

  it('все три писателя головы объявляют ОДИН адрес', async () => {
    // Done gate #1873: og:image, twitter:image и JSON-LD `image` расходиться не
    // имеют права — иначе краулер увидит второй адрес того же файла.
    const input = `${SITE}/gallery/3860/conversions/x-detail_hd.jpg`
    const head = await socialPreviewFromScript(input)
    // С #1204 адрес остаётся на своём family-роуте: ступень по-прежнему обязана
    // проставиться (без неё краулер получит мастер), а кэш nginx даёт #1920.
    const expected = `${SITE}/gallery/3860/conversions/x-detail_hd.jpg?w=1280`

    expect(normalizeOgImageUrl(input)).toBe(expected)
    expect({
      og: head.meta('property', 'og:image'),
      twitter: head.meta('name', 'twitter:image'),
      jsonLd: (head.jsonLd('travel-article-jsonld')?.image as string[] | undefined)?.[0],
    }).toEqual({ og: expected, twitter: expected, jsonLd: expected })
  })

  it('кладёт в JSON-LD те же даты, что readTravelArticleDates (#3365)', async () => {
    const cases = [
      {
        name: 'Хала Крупова',
        description: 'Поход',
        gallery: [{ url: `${SITE}/gallery/1.jpg` }],
        created_at: '2017-02-01T12:00:00Z',
        updated_at: '2026-09-23T07:54:00Z',
        published_at: '2026-11-02T21:37:00.883Z',
        published_at_estimated: false,
        content_updated_at: '2026-10-05T09:00:00Z',
      },
      {
        name: 'Хала Крупова',
        description: 'Поход',
        gallery: [{ url: `${SITE}/gallery/1.jpg` }],
        created_at: '2017-02-01T12:00:00Z',
        updated_at: '2026-09-23T07:54:00Z',
        published_at: '2026-10-18T00:00:00Z',
        published_at_estimated: true,
      },
    ]
    for (const travel of cases) {
      const head = runPreloadScript(travel)
      await new Promise((resolve) => setTimeout(resolve, 0))
      const dates = readTravelArticleDates(travel)
      const jsonLd = head.jsonLd('travel-article-jsonld')
      expect(jsonLd?.datePublished ?? null).toBe(dates.datePublished)
      expect(jsonLd?.dateModified ?? null).toBe(dates.dateModified)
    }
  })

  it('адрес без `?w=` не появляется ни на одном писателе меты', async () => {
    // Механизм дефекта, а не его пересказ: до правки скрипт клал сюда голый
    // ownership-адрес — мастер с `no-store` по 0.4–1 МБ на обход краулера.
    const head = await socialPreviewFromScript(
      `${SITE}/gallery/3860/conversions/x-detail_hd.jpg`,
    )
    for (const value of [head.meta('property', 'og:image'), head.meta('name', 'twitter:image')]) {
      expect(value).toContain('w=1280')
      // Голый ownership-адрес — это адрес БЕЗ ступени; сам family-роут с #1204
      // законен, поэтому дефект ловится отсутствием `?w=`, а не именем роута.
      expect(value).not.toMatch(/\/gallery\/3860\/conversions\/[^?]+$/)
    }
  })

  /**
   * #1204: скрипт греет ровно тот адрес, который затем запросит `<img>`.
   *
   * У `optimizeImageUrl` (`servedFromDurableFamily`, `utils/imageProxy.ts`)
   * `q`/`fit` уходят только на legacy-роут (так же было и у SSG-зеркала до #2766).
   * Пока conversion-ключи переписывались, все стороны сходились сами собой; после снятия rewrite
   * безусловные `q`/`fit` здесь дали бы preload `?w=…&q=…&fit=contain` против
   * `<img> ?w=…` — второй cache-key и вторая загрузка LCP-кадра (#1146).
   * Этот скрипт — единственная копия правила вне `utils/imageProxy.ts`,
   * поэтому сверяется здесь отдельно.
   */
  it('preload-скрипт не шлёт `q`/`fit` на family-роут и шлёт их на legacy', async () => {
    const family = runPreloadScript({
      name: 'x',
      gallery: [{ url: `${SITE}/gallery/3860/conversions/x-detail_hd.jpg` }],
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    const familyHrefs = family.preloadHrefs()
    // Кардинальность пинится намеренно: `imagesrcset` ставится только при
    // непустом наборе кандидатов, и исчезни он (или переименуйся атрибут —
    // ровно тот класс дефекта, который правится этим тестом), список схлопнулся
    // бы до одного href, а проверка ниже осталась бы зелёной на пустом месте.
    // desktop-ветка харнесса: href самой широкой ступени + три кандидата.
    expect(familyHrefs).toHaveLength(4)
    for (const href of familyHrefs) {
      expect(href).toContain('w=')
      expect(href).not.toMatch(/[?&]q=/)
      expect(href).not.toMatch(/[?&]fit=/)
    }

    // Адрес, уже пришедший из API на legacy-роуте, параметры получает: там ресайз
    // идёт в момент запроса. Своего rewrite у `buildOptimizedUrl` нет (он живёт
    // только в `toSocialPreviewUrl`, для меты), поэтому вход берётся готовым.
    //
    // Это pin ветки, а НЕ доказательство паритета с `<img>`: скрипт шлёт `q`
    // как есть (82/72), а `optimizeImageUrl` снапит его вверх по лестнице
    // (85/80). На адресах, которые реально приходят из API (family-классы и
    // прямые ссылки в бакет), ветка недостижима, поэтому лестница качества сюда
    // не копируется — копий правил в этом скрипте и так три.
    const legacy = runPreloadScript({
      name: 'x',
      gallery: [{ url: `${SITE}/media-resize/uploads/1614096729IMG_6960.JPG` }],
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    const legacyHrefs = legacy.preloadHrefs()
    expect(legacyHrefs.length).toBeGreaterThan(0)
    expect(legacyHrefs.every((href) => href.includes('/media-resize/'))).toBe(true)
    expect(legacyHrefs.every((href) => /[?&]fit=contain/.test(href))).toBe(true)
  })

  it('набор входов покрывает ветку переписывания и ветку «не трогаем»', async () => {
    // Без этого `it.each` выше был бы зелёным и на наборе, где переписывать нечего.
    const previews = SOCIAL_PREVIEW_INPUTS.map((input) => normalizeOgImageUrl(input) as string)
    expect(previews.some((url) => /\/media-resize\/uploads\//.test(url))).toBe(true)
    expect(previews.some((url) => !url.includes('/media-resize/'))).toBe(true)
    // С #1204 conversion-ключ за family-роутом на legacy-роут не уезжает: у обоих
    // писателей он остаётся собой, и набор обязан этот класс содержать.
    expect(previews.every((url) => !url.includes('/media-resize/legacy/'))).toBe(true)
    expect(
      previews.some((url) => /\/gallery\/3860\/conversions\/[^?]+\?w=/.test(url)),
    ).toBe(true)
  })

  it.each([...DERIVATIVE_WIDTHS_BY_ROUTE.keys()])(
    'ступень семейства %s взята из контракта, а не из устаревшей копии',
    async (route) => {
      // Набор выше водит по классам ПЕРЕПИСЫВАНИЯ и до половины семейств не
      // доходит: обложкой travel бывают не все. Ступень при этом копия ведёт для
      // каждого — разойдись она на `trip-cover`, дефект всплыл бы прод-замером.
      const head = await socialPreviewFromScript(`${SITE}/${route}/1/cover.webp`)
      expect(head.meta('property', 'og:image')).toBe(
        `${SITE}/${route}/1/cover.webp?w=${socialPreviewWidthForRoute(route)}`,
      )
    },
  )

  it('в копии перечислены ровно те же семейства, что в контракте', () => {
    // Поведенческая проверка выше ходит по ключам контракта и лишнюю строку в
    // копии не увидит: семейство, которого в контракте нет, получило бы ширину
    // там, где TS её не ставит.
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'public/travel-hero-preload-v2.js'),
      'utf8',
    )
    const block = /var SOCIAL_PREVIEW_WIDTH_BY_ROUTE = \{([\s\S]*?)\};/.exec(source)
    if (!block) throw new Error('SOCIAL_PREVIEW_WIDTH_BY_ROUTE не найден в preload-скрипте')

    const mirrored = Array.from(block[1].matchAll(/'([a-z-]+)':\s*(\d+)/g))
    expect(mirrored.map((match) => match[1]).sort()).toEqual(
      [...DERIVATIVE_WIDTHS_BY_ROUTE.keys()].sort(),
    )
    for (const match of mirrored) {
      expect({ route: match[1], width: Number(match[2]) }).toEqual({
        route: match[1],
        width: socialPreviewWidthForRoute(match[1]),
      })
    }
  })

  it('пустая галерея оставляет дефолтную обложку, а не выдуманный адрес', async () => {
    const head = runPreloadScript({ name: 'Хала Крупова', gallery: [] })
    await new Promise((resolve) => setTimeout(resolve, 0))
    // Та же обложка 1200×630, что у SSR и Helmet (utils/seo.ts), а не квадратный логотип.
    expect(head.meta('property', 'og:image')).toBe(`${SITE}${DEFAULT_OG_IMAGE_PATH}`)
  })
})
