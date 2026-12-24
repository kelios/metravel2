import type { Page, Route } from '@playwright/test'

import type { ApiQuestMeta } from '../api/quests'
import { expect, test } from './fixtures'
import { preacceptCookies } from './helpers/navigation'
import { LOCALE_PREFERENCE_STORAGE_KEY } from '../i18n/localeStorage'

/**
 * #2170: кадр до гидратации. Его рисует браузер из статического HTML, и на
 * медленной сети он держится десятки секунд (замер прода 04.10.2026,
 * 250 кбит/с: 23 с до исполнения скриптов). В этом кадре обязаны быть логотип
 * и настоящие иконки, а каталог — показывать каркас на месте контента.
 *
 * Кадр без JS снимается детерминированно: чанки приложения блокируются, сеть
 * не эмулируется, поэтому проверка не зависит от нагрузки хоста.
 */

const PHONE = { width: 390, height: 844 } as const
const APP_SCRIPTS = '**/_expo/static/js/**'
// После `waitUntil: 'commit'` документа ещё может не быть — предикаты обязаны это переживать.
const ICON_FONT_READY = () =>
  Boolean(document.documentElement?.classList.contains('icon-font-ready'))
const APP_HYDRATED = () =>
  Boolean(document.documentElement?.classList.contains('app-hydrated'))

/** Квест каталога: достаточно, чтобы каркас сменился контентом. */
const QUEST = {
  id: 990_170,
  quest_id: 'e2e-first-frame-quest',
  title: 'E2E: кадр до гидратации',
  points: 5,
  city_id: '990170',
  city_name: 'Минск',
  country_id: '3',
  country_name: 'Беларусь',
  country_code: 'BY',
  lat: 53.9,
  lng: 27.56,
  duration_min: 60,
  difficulty: 'easy',
  tags: { urban: true },
  pet_friendly: true,
  cover_url: null,
  rating_avg: null,
  rating_count: 0,
  user_rating: null,
  // Двух квестов с двумя прохождениями хватает, чтобы каталог предложил сортировку
  // «Популярные» — как на проде; именно её чип резервирует каркас шапки.
  completions_count: 3,
  is_completed_by_me: false,
  first_completer: null,
} satisfies ApiQuestMeta

const CATALOG: ApiQuestMeta[] = [
  QUEST,
  {
    ...QUEST,
    id: 990_171,
    quest_id: 'e2e-first-frame-quest-2',
    title: 'E2E: второй квест каталога',
    completions_count: 2,
  },
]

const fulfillJson = (route: Route, body: unknown) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })

type StaticFrame = {
  hydrated: boolean
  logoLoaded: boolean
  controls: { label: string | null; drawn: boolean }[]
  icons: {
    visible: boolean
    fontSize: number
    glyph: boolean
    width: number
    minWidth: number
  }[]
  fontLoaded: boolean
  skeletonCells: { width: number; height: number; animated: boolean }[]
  countRow: boolean
}

const readStaticFrame = (page: Page): Promise<StaticFrame> =>
  page.evaluate(() => {
    const logo = document.querySelector<HTMLImageElement>(
      '[data-header-logo-image] img',
    )
    const icons = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="main-header"] [data-icon-font], [data-testid="quests-content-header"] [data-icon-font]',
      ),
    )
      // Иконку, скрытую вместе с родителем (шеврон переключателя языка на телефоне),
      // не считаем: проверяется именно показ глифа после загрузки шрифта.
      .filter(
        (node) =>
          node.parentElement &&
          getComputedStyle(node.parentElement).visibility === 'visible',
      )
      .filter((node) => node.getBoundingClientRect().width > 0)
      .map((node) => {
        const style = getComputedStyle(node)
        return {
          visible: style.visibility === 'visible',
          fontSize: parseFloat(style.fontSize),
          glyph:
            (node.textContent || '').length > 0 &&
            /feather/i.test(style.fontFamily),
          width: node.getBoundingClientRect().width,
          minWidth: parseFloat(node.style.minWidth),
        }
      })
    const controls = Array.from(
      document.querySelectorAll<HTMLElement>(
        // Кнопки шапки (#2314): «карта» и «город» — в ряду поиска, фильтры —
        // в горизонтальной ленте чипов.
        '[data-testid="quests-mobile-controls"] button, [data-testid="quests-mobile-chips"] button',
      ),
    ).map((button) => {
      const glyph = button.querySelector<HTMLElement>('[data-icon-font]')
      return {
        label: button.getAttribute('aria-label'),
        drawn:
          Boolean(button.querySelector('svg')) ||
          Boolean(glyph && glyph.textContent),
      }
    })
    const skeletonCells = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid="quests-grid-skeleton"] > div',
      ),
    ).map((cell) => {
      const rect = cell.getBoundingClientRect()
      return {
        width: rect.width,
        height: rect.height,
        animated: Array.from(cell.children).some(child => {
          const style = getComputedStyle(child)
          const plate = child.getBoundingClientRect()
          return style.animationName !== 'none' && style.animationPlayState === 'running'
            && Math.abs(plate.width - rect.width) <= 1 && Math.abs(plate.height - rect.height) <= 1
        }),
      }
    })
    return {
      hydrated: document.documentElement.classList.contains('app-hydrated'),
      logoLoaded: Boolean(logo && logo.complete && logo.naturalWidth > 0),
      controls,
      icons,
      fontLoaded: document.fonts.check('17px feather'),
      skeletonCells,
      countRow: Boolean(
        document.querySelector('[data-testid="quests-count-row"]'),
      ),
    }
  })

test.describe('кадр до гидратации (#2170)', () => {
  test('каталог квестов без JS: логотип, иконки и каркас карточек на месте', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE)
    await preacceptCookies(page)
    await page.route(APP_SCRIPTS, (route) => route.abort())

    await page.goto('/quests', { waitUntil: 'load' })
    await expect(page.getByTestId('quests-seo-faq')).toBeVisible()
    await page.waitForFunction(ICON_FONT_READY, null, { timeout: 30_000 })
    // Разметку приложения открывает класс `rnw-styles-ready` (два кадра после
    // таблицы стилей): локально шрифт успевает раньше, и корень ещё скрыт.
    await page.waitForFunction(
      () => document.documentElement.classList.contains('rnw-styles-ready'),
      null,
      { timeout: 30_000 },
    )

    const frame = await readStaticFrame(page)

    // Скрипты приложения не исполнялись: всё ниже нарисовано из статического HTML.
    expect(frame.hydrated).toBe(false)
    expect(
      frame.logoLoaded,
      'логотип бренд-строки загружен до гидратации',
    ).toBe(true)

    // Пять кнопок шапки каталога (две в ряду поиска, три чипа фильтров): ни
    // одной пустой клетки.
    expect(frame.controls.length).toBeGreaterThanOrEqual(5)
    expect(frame.controls.filter((control) => !control.drawn)).toEqual([])

    // Иконки — настоящие глифы своей гарнитуры, а не код запасного шрифта.
    expect(frame.fontLoaded).toBe(true)
    expect(frame.icons.length).toBeGreaterThanOrEqual(6)
    for (const icon of frame.icons) {
      expect(icon).toMatchObject({ visible: true, glyph: true })
      expect(icon.fontSize).toBeGreaterThan(0)
      // Глиф Feather занимает ровно свою клетку: резерв места совпал с итогом.
      expect(Math.abs(icon.width - icon.minWidth)).toBeLessThanOrEqual(0.5)
    }

    // Фото 380:260 и подписи под ним (155 px), одна пульсирующая плашка на всю карточку.
    expect(frame.skeletonCells).toHaveLength(6)
    for (const cell of frame.skeletonCells) {
      expect(cell.animated).toBe(true)
      expect(
        Math.abs(cell.height - ((cell.width * 260) / 380 + 155)),
      ).toBeLessThanOrEqual(1)
    }
    // Чипы сортировки на телефоне дописываются в конец горизонтальной ленты и
    // по вертикали ничего не сдвигают — резервировать под них место не нужно.
    expect(frame.countRow, 'строка счётчика зарезервирована').toBe(true)
  })

  test('медленная сеть: логотип и шрифт иконок готовы раньше гидратации', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'эмуляция сети идёт через CDP')
    await page.setViewportSize(PHONE)
    await preacceptCookies(page)

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 600,
      downloadThroughput: (250 * 1000) / 8,
      uploadThroughput: (250 * 1000) / 8,
    })

    await page.goto('/quests', { waitUntil: 'commit' })
    await page.waitForFunction(ICON_FONT_READY, null, { timeout: 60_000 })
    await page.waitForFunction(
      () => {
        const logo = document.querySelector<HTMLImageElement>(
          '[data-header-logo-image] img',
        )
        return Boolean(logo && logo.complete && logo.naturalWidth > 0)
      },
      null,
      { timeout: 60_000 },
    )

    // Скрипты приложения (сотни килобайт) на этом канале ещё в пути: иконки и
    // логотип не ждут ни их, ни гидратации. Запись о ресурсе появляется только
    // по окончании загрузки, поэтому её отсутствие и есть «бандл ещё не пришёл».
    expect(await page.evaluate(APP_HYDRATED)).toBe(false)
    const entryBundleLoaded = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .some((entry) => /\/_expo\/static\/js\/web\/entry-/.test(entry.name)),
    )
    expect(entryBundleLoaded, 'entry-бандл приложения ещё загружается').toBe(
      false,
    )
  })

  // Широкий экран здесь не для галочки: серверная разметка всегда узкая, и каркас,
  // зависящий от ширины из JS, перекладывался на desktop при гидратации (CLS 0,034
  // на 1280, 0,057 на 1440 — замер прода 05.10.2026).
  for (const viewport of [
    PHONE,
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    test(`каталог квестов ${viewport.width}: гидратация и ответ API не двигают каркас и тело каталога`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await preacceptCookies(page)
      await page.addInitScript(() => {
        ;(window as any).__firstFrameCls = 0
        ;(window as any).__firstFrameShifts = []
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as any[]) {
            if (entry.hadRecentInput) continue
            ;(window as any).__firstFrameCls += entry.value
            ;(window as any).__firstFrameShifts.push({
              value: entry.value,
              sources: (entry.sources ?? []).map((source: any) => ({
                node: source.node?.getAttribute?.('data-testid') ?? source.node?.nodeName,
                text: source.node?.textContent?.slice(0, 80),
                previousRect: source.previousRect,
                currentRect: source.currentRect,
              })),
            })
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })

      // Ответ каталога задержан: каркас успевает отрисоваться, и смена каркаса
      // контентом происходит уже на живом экране.
      let releaseCatalog: () => void = () => {}
      const catalogGate = new Promise<void>((resolve) => {
        releaseCatalog = resolve
      })
      await page.route(
        (url) => url.pathname === '/api/quests/',
        async (route) => {
          await catalogGate
          await fulfillJson(route, CATALOG)
        },
      )

      await page.goto('/quests', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('quests-grid-skeleton')).toBeVisible({
        timeout: 30_000,
      })
      await page.waitForFunction(APP_HYDRATED, null, { timeout: 60_000 })

      const body = page.getByTestId('quests-content-body')
      const topBefore = (await body.boundingBox())?.y
      const faq = page.getByTestId('quests-seo-faq')
      await expect(faq).toBeAttached()
      await expect(faq).toBeHidden()

      releaseCatalog()
      await expect(page.getByTestId('quests-grid')).toBeVisible({
        timeout: 30_000,
      })
      await expect(page.getByTestId('quests-grid').getByTestId(/^quest-card-media-/)).toHaveCount(CATALOG.length)
      await expect(page.getByTestId('quests-sort-popular')).toBeVisible()
      await expect(page.getByTestId('quests-grid-skeleton')).toHaveCount(0)

      // Короткая выдача поднимает FAQ в видимую область. Дожидаемся отрисовки
      // нового ряда и доставки layout-shift в PerformanceObserver.
      await expect(faq).toBeVisible()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const topAfter = (await body.boundingBox())?.y
      expect(topAfter, 'тело каталога не сдвигается при ответе API').toBe(
        topBefore,
      )
      const cls = await page.evaluate(() => ({
        value: (window as any).__firstFrameCls,
        shifts: (window as any).__firstFrameShifts,
      }))
      expect(cls.value, `CLS sources: ${JSON.stringify(cls.shifts)}`).toBeLessThanOrEqual(0.01)
    })
  }
})

/**
 * Интро каталога с 768 px — один ряд: текст в одну строку, «Подробнее» и ссылка
 * на сценарий; на узкой колонке ссылка переносится на вторую строку. Сервер
 * отдаёт телефонную разметку интро, поэтому в первом кадре ряд собирает CSS
 * (`app/global.css`, правила `quests-seo-*`), а после гидратации — стили
 * `screens/tabs/QuestsSeoIntroFaq.tsx`. Тест держит их совпадение: разойдись
 * они, интро сменит высоту и сдвинет сетку квестов.
 */
type IntroFrame = Record<'intro' | 'lead' | 'toggle' | 'link', number[]>

/** Вертикальная геометрия ряда относительно интро. Ряд следует за сеткой,
 * поэтому абсолютная координата может меняться с количеством загруженных карточек. */
const readIntroFrame = (page: Page): Promise<IntroFrame> =>
  page.evaluate(() => {
    const intro = document.querySelector('[data-testid="quests-seo-intro"]')?.getBoundingClientRect()
    const rows = (testId: string) => {
      const box = document
        .querySelector(`[data-testid="${testId}"]`)
        ?.getBoundingClientRect()
      return box && intro ? [Math.round(box.y - intro.y), Math.round(box.height)] : []
    }
    return {
      intro: rows('quests-seo-intro'),
      lead: rows('quests-seo-lead'),
      toggle: rows('quests-seo-lead-toggle'),
      link: rows('quests-seo-scenario-link'),
    }
  })

test.describe('интро каталога квестов в одну строку', () => {
  const INTRO_ROW_HEIGHT = 44
  for (const { viewport, rows } of [
    { viewport: { width: 768, height: 1024 }, rows: 2 },
    { viewport: { width: 1280, height: 800 }, rows: 1 },
  ]) {
    test(`${viewport.width}: ряд интро одинаков до и после гидратации`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await preacceptCookies(page)
      await page.route(
        (url) => url.pathname === '/api/quests/',
        (route) => fulfillJson(route, CATALOG),
      )
      await page.route(APP_SCRIPTS, (route) => route.abort())

      await page.goto('/quests', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('quests-seo-scenario-link')).toBeVisible({
        timeout: 30_000,
      })
      // Таблица стилей подключается неблокирующе — ждём, пока ряд соберётся.
      await expect
        .poll(async () => (await readIntroFrame(page)).intro[1], {
          message: 'высота интро в кадре без JS',
          timeout: 15_000,
        })
        .toBe(rows * INTRO_ROW_HEIGHT)
      const staticFrame = await readIntroFrame(page)
      expect(await page.evaluate(APP_HYDRATED)).toBe(false)

      await page.unroute(APP_SCRIPTS)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.waitForFunction(APP_HYDRATED, null, { timeout: 60_000 })
      await expect(page.getByTestId('quests-grid')).toBeVisible({
        timeout: 30_000,
      })
      await expect.poll(() => page.evaluate(() => {
        const grid = document.querySelector('[data-testid="quests-grid"]')
        const intro = document.querySelector('[data-testid="quests-seo-intro"]')
        return !!(grid && intro && (grid.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING))
      })).toBe(true)
      await expect
        .poll(() => readIntroFrame(page), {
          message: 'ряд интро после гидратации и ответа каталога',
          timeout: 15_000,
        })
        .toEqual(staticFrame)

      // Развёрнутый текст занимает свои строки, «Свернуть» и ссылка — ряд под ним.
      await page.getByTestId('quests-seo-lead-toggle').click()
      const expanded = await readIntroFrame(page)
      expect(expanded.lead[1]).toBeGreaterThan(staticFrame.lead[1])
      expect(expanded.toggle[0]).toBeGreaterThanOrEqual(
        expanded.lead[0] + expanded.lead[1],
      )
      expect(expanded.link[0]).toBe(expanded.toggle[0])
    })
  }
})

/**
 * #2257: на главной (`travel-route`) оболочка приложения видна с первого кадра,
 * а класс `rnw-styles-ready` встаёт только через два кадра. Состояние «между»
 * снимается детерминированно: чанки приложения заблокированы, а сам класс
 * запрещён init-скриптом.
 *
 * До #2766 статическая сборка дописывала рядом с `#root` SSG-двойник «Городских
 * квестов», и он сжимал оболочку в этом кадре. Теперь квесты главной рендерит
 * SSR внутри `#root` (loader `questDiscoveryLoader`, вид `home`), а блока вне
 * `#root` нет ни в одной сборке — тест держит, что он не вернулся и что
 * оболочка по-прежнему во всю ширину.
 */

test.describe('главная до гидратации (#2257)', () => {
  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 1280, height: 800 },
    PHONE,
  ]) {
    test(`${viewport.width}: оболочка во всю ширину в первом кадре, без блока квестов вне #root`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport)
      await preacceptCookies(page)
      await page.route(APP_SCRIPTS, (route) => route.abort())
      await page.addInitScript(() => {
        const add = DOMTokenList.prototype.add
        DOMTokenList.prototype.add = function (...tokens: string[]) {
          return add.apply(this, tokens.filter((token) => token !== 'rnw-styles-ready'))
        }
      })

      await page.goto('/', { waitUntil: 'load' })

      const frame = await page.evaluate(() => {
        const main = document.getElementById('main-content')
        const rect = main?.getBoundingClientRect()
        return {
          travelRoute: document.documentElement.classList.contains('travel-route'),
          stylesReady: document.documentElement.classList.contains('rnw-styles-ready'),
          mainX: rect?.x ?? -1,
          mainWidth: rect?.width ?? 0,
          rootWidth: document.getElementById('root')?.getBoundingClientRect().width ?? 0,
          // Любой блок квестов главной вне `#root` снова встал бы в ряд с ним.
          outOfRootQuestBlocks: Array.from(
            document.querySelectorAll('[data-ssg-home-quests]'),
          ).filter((node) => !node.closest('#root')).length,
        }
      })

      expect(frame.travelRoute).toBe(true)
      expect(frame.stylesReady, 'состояние до rnw-styles-ready').toBe(false)
      expect(frame.outOfRootQuestBlocks).toBe(0)
      // Оболочка с первого кадра во всю ширину (было 840,0 425×800 на 1280).
      expect(frame.mainX).toBe(0)
      expect(frame.rootWidth).toBeGreaterThan(0)
      expect(Math.abs(frame.mainWidth - frame.rootWidth)).toBeLessThanOrEqual(1)
    })
  }
})

/**
 * #2258 (механизм #2112): раскладка «от ширины» на статической странице /app.
 * Первый кадр снимается без скриптов приложения, итог — после гидратации; узлы,
 * зависящие от ширины (кегль `Heading`, карточки возможностей), обязаны стоять
 * там же. Было на 1280: `h1` 31 → 38 px, всё ниже съезжало на 7 px (CLS 0,095).
 */
test.describe('/app до и после гидратации (#2258)', () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    PHONE,
  ]) {
    test(`${viewport.width}: заголовки и карточки не перекладываются гидратацией`, async ({
      browser,
    }) => {
      const headings = [
        ['H1', 'MeTravel — путешествия в кармане'],
        ['H2', 'Что внутри'],
        ['H3', 'Карта мест'],
        ['H3', 'Городские квесты'],
        ['H3', 'Путеводители'],
        ['H3', 'Своё избранное'],
        ['H2', 'Перед поездкой: что доступно офлайн'],
        ['H2', 'Как установить'],
        ['H3', 'Откройте App Store или Google Play'],
        ['H3', 'Установите приложение'],
        ['H3', 'Откройте приложение'],
        ['H3', 'Как обновить вручную'],
      ]
      const measure = (page: Page) =>
        page.evaluate(() => {
          const main = document.getElementById('main-content')!
          const mainRect = main.getBoundingClientRect()
          // #3736: each feature and installation step is an H3 under its H2.
          // Include every heading level to catch an extra or misnested heading.
          return [...main.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')].map((node) => {
            const rect = node.getBoundingClientRect()
            const exposed = !node.closest('[aria-hidden="true" i],[hidden],[inert]')
            let transparent = false
            for (let ancestor: Element | null = node; ancestor; ancestor = ancestor.parentElement) {
              if (Number(getComputedStyle(ancestor).opacity) === 0) {
                transparent = true
                break
              }
            }
            return {
              tag: node.tagName,
              text: node.textContent?.trim(),
              x: Math.round(rect.x - mainRect.x),
              y: Math.round(rect.y - mainRect.y),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              visible: exposed && !transparent && rect.width > 0 && rect.height > 0 &&
                getComputedStyle(node).visibility === 'visible',
            }
          })
        })

      const staticContext = await browser.newContext({ viewport })
      const staticPage = await staticContext.newPage()
      await preacceptCookies(staticPage)
      await staticPage.route(APP_SCRIPTS, (route) => route.abort())
      await staticPage.goto('/app', { waitUntil: 'load' })
      await staticPage.waitForFunction(
        () => document.documentElement.classList.contains('rnw-styles-ready'),
        null,
        { timeout: 30_000 },
      )
      const firstFrame = await measure(staticPage)
      await staticContext.close()

      const liveContext = await browser.newContext({ viewport })
      const livePage = await liveContext.newPage()
      await preacceptCookies(livePage)
      await livePage.goto('/app', { waitUntil: 'load' })
      await livePage.waitForFunction(APP_HYDRATED, null, { timeout: 60_000 })
      const hydrated = await measure(livePage)
      await liveContext.close()

      expect(firstFrame.map(({ tag, text }) => [tag, text])).toEqual(headings)
      expect(firstFrame.every(({ visible }) => visible)).toBe(true)
      expect(hydrated).toEqual(firstFrame)
    })
  }
})

/**
 * #2320: сохранённый срез каталога (`quests_selected_city_v2`) React применяет
 * после гидратации, а статический HTML один для всех и несёт SEO-вводку над
 * сеткой. Скрипт головы ставит класс до первого кадра, и CSS прячет вводку —
 * снятие её React-ом ничего не двигает (было: сетка 645 → 234 на 390, CLS 0,32).
 */
test.describe('каталог квестов с сохранённым срезом (#2320)', () => {
  for (const viewport of [PHONE, { width: 1280, height: 800 }]) {
    test(`${viewport.width}: восстановленный срез не сдвигает сетку`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await preacceptCookies(page)
      await page.addInitScript((cityId) => {
        window.localStorage.setItem('quests_selected_city_v2', cityId)
        ;(window as any).__firstFrameCls = 0
        ;(window as any).__firstFrameShifts = []
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as any[]) {
            if (entry.hadRecentInput) continue
            ;(window as any).__firstFrameCls += entry.value
            ;(window as any).__firstFrameShifts.push({
              value: entry.value,
              sources: (entry.sources ?? []).map((source: any) => ({
                node: source.node?.getAttribute?.('data-testid') ?? source.node?.nodeName,
                previousRect: source.previousRect,
                currentRect: source.currentRect,
              })),
            })
          }
        }).observe({ type: 'layout-shift', buffered: true })
      }, QUEST.city_id)

      let releaseCatalog: () => void = () => {}
      const catalogGate = new Promise<void>((resolve) => {
        releaseCatalog = resolve
      })
      await page.route(
        (url) => url.pathname === '/api/quests/',
        async (route) => {
          await catalogGate
          await fulfillJson(route, CATALOG)
        },
      )

      await page.goto('/quests', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('quests-grid-skeleton')).toBeVisible({ timeout: 30_000 })
      await page.waitForFunction(APP_HYDRATED, null, { timeout: 60_000 })

      releaseCatalog()
      await expect(page.getByTestId('quests-grid')).toBeVisible({ timeout: 30_000 })
      // Срез восстановлен и отрисован: класс первого кадра снят, вводки нет.
      await page.waitForFunction(
        () => !document.documentElement.classList.contains('quests-slice-restored'),
        null,
        { timeout: 30_000 },
      )
      await expect(page.locator('[data-quests-seo-slot]')).toHaveCount(0)
      const cls = await page.evaluate(() => ({
        value: (window as any).__firstFrameCls,
        shifts: (window as any).__firstFrameShifts,
      }))
      expect(cls.value, `CLS sources: ${JSON.stringify(cls.shifts)}`).toBeLessThanOrEqual(0.01)
    })
  }
})

/**
 * #2754: на посадочной города заметки о местах (бандлы квестов, грузятся после
 * простоя) стоят ВЫШЕ «Маршрутов» и «Соседних городов». Секции, нарисованные до
 * бандлов, уезжали вниз на сотни пикселей (CLS 0,33 на 390). Подвал города
 * встаёт одним блоком, когда набор заметок окончателен.
 */
test.describe('посадочная города квестов (#2754)', () => {
  const CITY_QUEST = { ...QUEST, quest_id: 'minsk-e2e-walk', city_alias: 'minsk' }
  const NEIGHBOUR_QUEST = {
    ...QUEST,
    id: 990_172,
    quest_id: 'grodno-e2e-walk',
    city_id: '990172',
    city_name: 'Гродно',
    city_alias: 'grodno',
    lat: 53.68,
    lng: 23.83,
  }
  const bundle = (questId: string) => ({
    quest_id: questId,
    title: `Квест ${questId}`,
    steps: [1, 2, 3].map((index) => ({
      step_id: `${questId}-${index}`,
      title: `Ратуша ${index}`,
      location: 'Площадь Свободы',
      story: [
        'Первое предложение о ратуше уходит на страницу квеста целиком.',
        'Второе предложение о ратуше тоже достаётся странице квеста.',
        `Внутри работает городской музей ${index} с коллекцией старых печатей и карт.`,
        `Под сводами по выходным играет духовой оркестр, а летом двор открыт до ночи ${index}.`,
      ].join(' '),
      answer_pattern: { type: 'any_text' },
    })),
  })

  for (const viewport of [PHONE, { width: 1280, height: 800 }]) {
    test(`${viewport.width}: заметки о местах не сдвигают маршруты и соседние города`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await preacceptCookies(page)
      await page.addInitScript(() => {
        ;(window as any).__firstFrameCls = 0
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as any[]) {
            if (!entry.hadRecentInput) (window as any).__firstFrameCls += entry.value
          }
        }).observe({ type: 'layout-shift', buffered: true })
      })

      await page.route(
        (url) => url.pathname === '/api/quests/',
        (route) => fulfillJson(route, [CITY_QUEST, NEIGHBOUR_QUEST]),
      )
      let releaseBundles: () => void = () => {}
      const bundlesGate = new Promise<void>((resolve) => {
        releaseBundles = resolve
      })
      await page.route(
        (url) => url.pathname.startsWith('/api/quests/by-quest-id/'),
        async (route) => {
          await bundlesGate
          const questId = new URL(route.request().url()).pathname.split('/').filter(Boolean).pop() ?? ''
          await fulfillJson(route, bundle(questId))
        },
      )

      await page.goto('/quests/minsk', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(APP_HYDRATED, null, { timeout: 60_000 })
      await expect(page.getByTestId('quests-grid')).toBeVisible({ timeout: 30_000 })
      // Каталог отрисован, бандлов ещё нет: подвала города нет целиком, а не
      // «соседи без заметок над ними».
      await expect(page.getByTestId('quest-city-nearby')).toHaveCount(0)

      releaseBundles()
      await expect(page.getByTestId('quest-city-walk')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('quest-city-nearby')).toBeVisible()
      expect(await page.evaluate(() => (window as any).__firstFrameCls)).toBeLessThanOrEqual(0.01)
    })
  }
})

// #2216: inspect real static hrefs while application chunks never execute.
test.describe('eager mobile navigation without application JS', () => {
  for (const route of ['/quests', '/']) {
    test(`${route}:5 real no-JS dock destinations and working More fallback on mobile390`, async ({ page }) => {
      await page.setViewportSize(PHONE)
      await preacceptCookies(page)
      await page.addInitScript(key => window.localStorage.setItem(key, JSON.stringify({ version: 1, mode: 'explicit', locale: 'ru' })), LOCALE_PREFERENCE_STORAGE_KEY)
      await page.route(APP_SCRIPTS, route => route.abort('blockedbyclient'))
      await page.goto(route, { waitUntil: 'domcontentloaded' })
      const dock = page.getByTestId('footer-dock-row')
      await expect(dock).toBeVisible()
      const anchors = dock.locator('a')
      await expect(anchors).toHaveCount(5)
      expect(await anchors.evaluateAll(nodes => nodes.map(a => a.getAttribute('href')))).toEqual(['/search', '/map', '/quests', '/profile', '/more'])
      await expect(page.getByTestId('header-more-fallback')).toBeVisible()
      expect(await anchors.evaluateAll(nodes => nodes.every(node => {
        const rect = node.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
        return rect.width > 0 && rect.height >= 44 && !!hit && node.contains(hit) && getComputedStyle(node).pointerEvents !== 'none'
      }))).toBe(true)
      expect(await page.evaluate(APP_HYDRATED)).toBe(false)
      await page.getByTestId(route === '/' ? 'header-more-fallback' : 'footer-item-more').click()
      await expect(page).toHaveURL(/\/more(?:[?#]|$)/)
      await expect(page.getByTestId('more-navigation-page')).toBeVisible()
      const links = page.getByTestId('more-navigation-page').locator('a')
      // #2779: `/more` несёт тот же набор, что лист «Ещё» (дока + навигация + документы).
      await expect(links.first()).toBeVisible()
      expect(await links.evaluateAll(nodes => nodes.map(a => a.getAttribute('href')))).toEqual(
        expect.arrayContaining(['/search', '/map', '/quests', '/profile', '/travelsby', '/places', '/trips', '/roulette', '/articles', '/history', '/privacy', '/contact']),
      )
      expect(await page.evaluate(APP_HYDRATED)).toBe(false)
      expect(await links.evaluateAll(nodes => nodes.every(a => a.getAttribute('href')?.startsWith('/') && a.getAttribute('href') !== '/more'))).toBe(true)
    })
  }
})
