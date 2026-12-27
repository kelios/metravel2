import fs from 'node:fs'
import path from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { gotoWithRetry, preacceptCookies } from './navigation'
import { classifyDarkBottomPixels, type BottomPixelResult } from './darkBottomPixels'
import { waitForMoreSheetController } from './chrome'

/**
 * #2094: общий замер мобильного бюджета экрана. Делится между тремя спеками:
 *  - `e2e/mobile-screen-budget.spec.ts` — все 13 экранов без мутаций
 *    бэкенда и экран прохождения квеста в трёх состояниях (#2147, гостем),
 *    дефолтный suite;
 *  - `e2e/mobile-screen-budget-production-smoke.spec.ts` — тот же код, но
 *    только `SCREENS[].isPublic`, для `E2E_SUITE=production-smoke`;
 *  - `e2e/mobile-screen-budget-trip-plan.live.spec.ts` — `/trips/plan/:id`,
 *    создаёт и удаляет тестовую поездку, только `E2E_SUITE=live-contract`.
 * Один тест = один экран = одна навигация: `measureScreenAllCombos` снимает
 * все 4 комбинации (2 вьюпорта × 2 темы) поверх неё через
 * `page.setViewportSize`/клик по `ThemeToggle`, без перезагрузки страницы
 * (см. комментарий на месте). Каждая комбинация пишет свою строку отдельным
 * файлом (`writeScreenResult`) — без общего файла на запись гонка между
 * параллельными тестами невозможна. `printResultsTable`/`readAllResults`
 * собирают все строки в один `test-results/mobile-screen-budget.json` и
 * печатают таблицу.
 */

export type Theme = 'light' | 'dark'

export type Viewport = { name: string; width: number; height: number }

// Card #2094: 390×844 (iPhone 12/13/14 mini/SE-class logical width) и 402×874
// (iPhone 16 Pro, источник отчётов TestFlight 1.0.5 (10)).
export const MOBILE_VIEWPORTS: Viewport[] = [
  { name: '390x844', width: 390, height: 844 },
  { name: '402x874', width: 402, height: 874 },
]

// #2198: экран прохождения квеста меряется по своему контракту — узкий короткий
// телефон 320×640 (короткая компоновка, маршрут в прокрутке) и 390×844 (прежняя
// закреплённая шапка). Общий набор выше на 320×640 не расширяется: пороги
// остальных экранов подобраны под 390/402.
export const QUEST_RUN_VIEWPORTS: [Viewport, Viewport] = [
  { name: '320x640', width: 320, height: 640 },
  { name: '390x844', width: 390, height: 844 },
]

export const THEMES: Theme[] = ['light', 'dark']

export type ScreenDef = {
  /** Стабильный ключ экрана для JSON/таблицы и порогов. */
  key: string
  /** Путь для `page.goto`. */
  path: string
  /**
   * Текст заголовка экрана — ровно тот, что рендерит сам экран (H1/шапка),
   * взят из того же i18n-ключа, который использует компонент. См. разбор в
   * задаче #2094: для экранов без собственного HeaderContextBar (top-level
   * разделы дока) это собственный H1 экрана, а не подпись раздела навигации —
   * иначе счётчик сравнивал бы два разных текста.
   */
  title: string
  requiresAuth: boolean
  /** Публичный экран — измеряется и в `E2E_SUITE=production-smoke`. */
  isPublic: boolean
  /**
   * testID существующего главного CTA экрана (не заводим новые testID —
   * карточка разрешает единственную правку продуктового кода, метку
   * `dataSet`). Если у экрана нет стабильного testID на CTA, поле опущено —
   * метрика `ctaOccluded` для него не считается (`null`), это отражено в
   * отчёте, а не подделывается.
   */
  ctaTestId?: string
  /**
   * #2147: экран без постоянного адреса (квест берётся из каталога) — реальные
   * путь и заголовок вычисляются перед навигацией; `path`/`title` выше тогда
   * только подпись.
   */
  resolveTarget?: (page: Page) => Promise<ScreenTarget>
  /**
   * #2147: состояние, до которого экран доводится действием пользователя после
   * открытия («Начать квест», финал). Повторяется после перезагрузки страницы —
   * должно быть идемпотентным.
   */
  prepare?: (page: Page) => Promise<void>
  /**
   * #2147: экран меряется гостем и в авторизованном прогоне — у вошедшего тот
   * же квест открывается экраном согласия (`QuestConsentGate`), а не прохождением.
   */
  guest?: boolean
  /** Собственная пара вьюпортов экрана вместо `MOBILE_VIEWPORTS`. */
  viewports?: [Viewport, Viewport]
}

export type ScreenTarget = { path: string; title: string }

/** Путь и заголовок экрана для замера: постоянные или вычисленные `resolveTarget`. */
export async function resolveScreenTarget(page: Page, screen: ScreenDef): Promise<ScreenTarget> {
  return screen.resolveTarget ? screen.resolveTarget(page) : { path: screen.path, title: screen.title }
}

type CatalogQuest = {
  quest_id: string
  city_id: string | number
  title: string
  points: number
  point_counts?: { start?: number; final?: number }
  /** #2193: без поля (старый бэкенд) квест читается как только русский. */
  available_locales?: string[]
}

/** Язык интерфейса сценария «контент на другом языке» (#2198). */
const FOREIGN_CONTENT_UI_LOCALE = 'pl'
let questRunTarget: Promise<ScreenTarget> | null = null

/**
 * Квест для замера экрана прохождения — из публичного каталога, по данным, без
 * жёсткого id: 10+ точек со стартом; из них первый с ролью финала, иначе первый
 * (локальная копия базы старее прода, ролей финала в ней может не быть).
 * Наличие перевода не требуется: к 17.12.2026 все 188 таких квестов переведены на
 * все языки, и сценарий иностранного контента сам отдаёт квест на языке источника
 * (`serveQuestInSourceLocale`). Каталог читается один раз на воркер.
 */
function resolveQuestRunTarget(page: Page): Promise<ScreenTarget> {
  if (!questRunTarget) {
    questRunTarget = (async () => {
      const eligible: CatalogQuest[] = []
      let read = 0
      for (let pageNo = 1; pageNo <= 30; pageNo += 1) {
        // Каталог без кэша на локальном бэке под нагрузкой отвечает до ~40 с.
        const response = await page.request.get(`/api/quests/?compact=1&page=${pageNo}`, { timeout: 90_000 })
        if (!response.ok()) break
        const body = (await response.json()) as { results?: CatalogQuest[]; next?: string | null }
        const results = body.results ?? []
        read += results.length
        eligible.push(...results.filter((q) =>
          q.points >= 10 &&
          (q.point_counts?.start ?? 0) > 0))
        if (!body.next || eligible.some((q) => (q.point_counts?.final ?? 0) > 0)) break
      }
      const quest = eligible.find((q) => (q.point_counts?.final ?? 0) > 0) ?? eligible[0]
      if (!quest) {
        throw new Error(`каталог квестов: нет квеста с 10+ точками и стартом (прочитано ${read})`)
      }
      return { path: `/quests/${quest.city_id}/${quest.quest_id}`, title: quest.title }
    })()
    questRunTarget.catch(() => {
      questRunTarget = null
    })
  }
  return questRunTarget
}

const QUEST_STATE_TIMEOUT = 60_000

/** До старта: стартовая карточка с кнопкой «Начать квест». */
async function prepareQuestIntro(page: Page): Promise<void> {
  await expect(page.getByTestId('quest-intro-start')).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
  // Без метки метрики экрана — `null` и молча не проверяются: у квеста это провал.
  await expect(page.locator('[data-screen-content="first"]').first()).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
}

const QUEST_SOURCE_LOCALE = 'ru'
const sourceLocaleServedPages = new WeakSet<Page>()

/**
 * Непереведённый квест бэкенд отдаёт на языке источника с `content_locale: ru`.
 * Реальный каталог переведён целиком, поэтому сценарий воспроизводит этот ответ:
 * запрос квеста на `FOREIGN_CONTENT_UI_LOCALE` получает ответ того же квеста на
 * языке источника. Остальные запросы идут на стенд как есть.
 */
async function serveQuestInSourceLocale(page: Page): Promise<void> {
  if (sourceLocaleServedPages.has(page)) return
  sourceLocaleServedPages.add(page)
  await page.route(
    (url) => url.pathname.startsWith('/api/quests/') && url.searchParams.get('lang') === FOREIGN_CONTENT_UI_LOCALE,
    async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const source = new URL(route.request().url())
      source.searchParams.set('lang', QUEST_SOURCE_LOCALE)
      const response = await route.fetch({ url: source.toString() })
      return route.fulfill({ response })
    },
  )
}

/**
 * #2198: до старта в польском интерфейсе на непереведённом квесте — в строке
 * статусов стоит пометка языка контента и не раздвигает шапку. Язык ставится
 * через сохранённое предпочтение и переживает перезагрузку при смене темы.
 */
async function prepareQuestIntroForeignContent(page: Page): Promise<void> {
  const notice = page.getByTestId('quest-content-locale-notice').first()
  await serveQuestInSourceLocale(page)
  if (!(await notice.isVisible().catch(() => false))) {
    await page.evaluate((locale) => localStorage.setItem(
      '@metravel/locale-preference:v1',
      JSON.stringify({ version: 1, mode: 'explicit', locale }),
    ), FOREIGN_CONTENT_UI_LOCALE)
    await page.reload()
  }
  await prepareQuestIntro(page)
  await expect(notice).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
}

/** Шаг 1: «Начать квест» нажата (гостевой прогресс живёт в браузере, бэкенд не меняется). */
async function prepareQuestStep1(page: Page): Promise<void> {
  const start = page.getByTestId('quest-intro-start')
  const firstCard = page.locator('[data-screen-content="first"]').first()
  await expect(firstCard).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
  if (await start.isVisible()) await start.click()
  await expect(start).toHaveCount(0, { timeout: QUEST_STATE_TIMEOUT })
  await expect(firstCard).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
}

/**
 * Финал: строка «Финал» в навигации прохождения (доступна всегда). На телефоне
 * она в листе «Маршрут» за полосой маршрута (#2149), от 600 px — пилюля.
 */
async function prepareQuestFinale(page: Page): Promise<void> {
  const panel = page.getByTestId('quest-finale-panel')
  if (await panel.isVisible()) return
  const strip = page.getByTestId('quest-route-strip')
  await expect(strip.or(page.getByTestId('quest-nav-finale')).first()).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
  if (await strip.isVisible()) await strip.click()
  const finale = page.getByTestId('quest-nav-finale').first()
  await expect(finale).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
  await finale.click()
  await expect(panel).toBeVisible({ timeout: QUEST_STATE_TIMEOUT })
}

export const SCREENS: ScreenDef[] = [
  { key: 'home', path: '/', title: 'Главная', requiresAuth: false, isPublic: true },
  {
    key: 'search',
    path: '/search',
    title: 'Поиск маршрутов и идей путешествий по Беларуси',
    requiresAuth: false,
    isPublic: true,
  },
  { key: 'quests', path: '/quests', title: 'Все квесты', requiresAuth: false, isPublic: true },
  {
    key: 'trips',
    path: '/trips',
    title: 'Поехали со мной',
    requiresAuth: false,
    isPublic: true,
    ctaTestId: 'public-trips-organize',
  },
  {
    key: 'trips-my',
    path: '/trips/my',
    title: 'Мои поездки',
    requiresAuth: true,
    isPublic: false,
    ctaTestId: 'my-trips-plan-cta',
  },
  {
    // Профиль открывается вкладкой «Маршруты» по умолчанию
    // (`ProfileScreen.tsx`: `useState<ProfileTabKey>('travels')`), отдельный
    // query-параметр не нужен.
    key: 'profile-routes',
    path: '/profile',
    title: 'Профиль',
    requiresAuth: true,
    isPublic: false,
  },
  { key: 'favorites', path: '/favorites', title: 'Хочу поехать', requiresAuth: true, isPublic: false },
  { key: 'history', path: '/history', title: 'Вы смотрели', requiresAuth: true, isPublic: false },
  { key: 'subscriptions', path: '/subscriptions', title: 'Подписки', requiresAuth: true, isPublic: false },
  { key: 'settings', path: '/settings', title: 'Настройки', requiresAuth: true, isPublic: false },
  {
    key: 'contact',
    path: '/contact',
    title: 'Контакты и обратная связь',
    requiresAuth: false,
    isPublic: true,
  },
  { key: 'about', path: '/about', title: 'О проекте', requiresAuth: false, isPublic: true },
  { key: 'userpoints', path: '/userpoints', title: 'Мои точки', requiresAuth: true, isPublic: false },
  // #2147: экран прохождения квеста — гостем, три состояния одного экрана.
  // Шапка и полоса шагов закреплены вне прокручиваемого блока
  // (`components/quests/QuestWizard.tsx`), это и меряет `pinnedChromeRatio`.
  ...([
    ['quest-run-intro', prepareQuestIntro],
    ['quest-run-intro-foreign-content', prepareQuestIntroForeignContent],
    ['quest-run-step1', prepareQuestStep1],
    ['quest-run-finale', prepareQuestFinale],
  ] as const).map(([key, prepare]) => ({
    key,
    path: '/quests/:city/:questId',
    title: '',
    requiresAuth: false,
    isPublic: true,
    guest: true,
    resolveTarget: resolveQuestRunTarget,
    prepare,
    viewports: QUEST_RUN_VIEWPORTS,
  })),
]

// `/trips/plan/:id` живёт в отдельной live-contract спеке (мутирует бэкенд —
// создаёт и удаляет тестовую поездку), но использует тот же набор метрик и
// тот же JSON. Ключ вынесен сюда, чтобы `MOBILE_SCREEN_BUDGET` был ровно один
// объект на все 14 экранов, как того требует карточка.
export const TRIP_PLAN_SCREEN_KEY = 'trips-plan-id'

export async function seedTheme(page: Page, theme: Theme) {
  await page.addInitScript((value: string) => {
    try {
      window.localStorage.setItem('theme', value)
    } catch {
      // ignore
    }
  }, theme)
}

export type FirstContentMeasurement = { top: number; viewportHeight: number; ratio: number } | null

/**
 * Верх первого элемента, помеченного `dataSet={{ screenContent: 'first' }}`,
 * относительно высоты вьюпорта. `boundingBox()` у Playwright уже
 * viewport-relative (учитывает текущий скролл), поэтому замер без ручного
 * скролла — это ровно «сколько высоты экрана съедено до начала контента».
 */
export async function measureFirstContentTop(page: Page): Promise<FirstContentMeasurement> {
  const locator = page.locator('[data-screen-content="first"]').first()
  if ((await locator.count()) === 0) return null
  const box = await locator.boundingBox()
  if (!box) return null
  const viewport = page.viewportSize()
  if (!viewport) return null
  return { top: box.y, viewportHeight: viewport.height, ratio: box.y / viewport.height }
}

export type PinnedChromeMeasurement = { pinnedTop: number; dock: number; viewportHeight: number; ratio: number } | null

/**
 * #2147: доля высоты окна, которую занимает закреплённое — то, что стоит на
 * месте, пока пользователь прокручивает содержимое. `firstContentTop` этого не
 * отличает: шапка, уезжающая вместе с экраном, и шапка над внутренним
 * прокручиваемым блоком дают одно и то же число.
 *
 * Закреплённый верх — максимум из (а) верха ближайшего прокручиваемого предка
 * метки первого содержимого (`overflow-y: auto|scroll` и либо `scrollHeight >
 * clientHeight`, либо высота блока ≥ 40% окна) и (б) низа видимых `fixed`/`sticky` элементов, прижатых к
 * верху окна (верх ≤ 1 px, низ в верхней половине окна, ширина ≥ половины
 * окна). (б) покрывает экраны, где прокручивается документ, и липкую шапку
 * внутри блока; максимум, а не сумма, — шапка не считается дважды.
 * Нижний док — реальный `footer-dock-wrapper` от его верха до низа окна, если
 * отрисован: `--mt-dock-h` задан медиа-запросом и не знает, есть ли док на
 * маршруте. Способ записан в §9 `docs/features/mobile-screen-shell-mock.md`.
 */
export async function measurePinnedChrome(page: Page): Promise<PinnedChromeMeasurement> {
  return page.evaluate(() => {
    const marker = document.querySelector('[data-screen-content="first"]')
    if (!marker) return null
    const vh = window.innerHeight
    const vw = window.innerWidth
    const isShown = (el: Element) => {
      const cs = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      return cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
    }

    // Прокручиваемый блок — тот, что переполнен, ИЛИ высокий (≥ 40% окна): короткое
    // содержимое (финал квеста) блок не переполняет, но шапка над ним всё равно
    // стоит на месте. Без второго условия поиск уходил к внешнему контейнеру с
    // верхом 0, и финал показывал 0,13 при той же шапке, что на шаге (0,26).
    let scrollerTop = 0
    for (let node = marker.parentElement; node && node !== document.body; node = node.parentElement) {
      const overflowY = getComputedStyle(node).overflowY
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        (node.scrollHeight > node.clientHeight + 1 || node.clientHeight >= vh * 0.4)
      ) {
        scrollerTop = Math.max(0, node.getBoundingClientRect().top)
        break
      }
    }

    let stuckBottom = 0
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      const position = getComputedStyle(el).position
      if (position !== 'fixed' && position !== 'sticky') continue
      if (!isShown(el)) continue
      const rect = el.getBoundingClientRect()
      if (rect.top > 1 || rect.bottom > vh / 2 || rect.width < vw / 2) continue
      stuckBottom = Math.max(stuckBottom, rect.bottom)
    }

    let dock = 0
    const dockEl = document.querySelector('[data-testid="footer-dock-wrapper"]')
    if (dockEl && isShown(dockEl)) {
      const top = dockEl.getBoundingClientRect().top
      if (top < vh && top > vh / 2) dock = vh - top
    }

    const pinnedTop = Math.max(scrollerTop, stuckBottom)
    return { pinnedTop, dock, viewportHeight: vh, ratio: (pinnedTop + dock) / vh }
  })
}

/**
 * Сколько раз точный текст заголовка виден в первом экране (без скролла).
 * Считает только «листовые» совпадения (без родительских обёрток с тем же
 * текстом, иначе вложенные `View`/`Text` задвоили бы счёт) и отбрасывает
 * sr-only узлы (техника `search.tsx`: `position:absolute` + `clip-path:
 * inset(50%)` / `clip: rect(0,0,0,0)`, ширина/высота ~1px) — они не «видны»
 * в смысле бага из карточки.
 */
export async function countVisibleTitleOccurrences(page: Page, title: string): Promise<number> {
  const target = String(title || '').trim()
  if (!target) return 0
  return page.evaluate((needle) => {
    function isSrOnly(el: Element): boolean {
      const rect = el.getBoundingClientRect()
      if (rect.width > 4 && rect.height > 4) return false
      const cs = getComputedStyle(el)
      return (
        cs.position === 'absolute' &&
        (cs.clipPath.includes('inset(50%') || cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.overflow === 'hidden')
      )
    }
    function isVisible(el: Element): boolean {
      const rect = el.getBoundingClientRect()
      if (rect.top > window.innerHeight || rect.bottom < 0) return false
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
      if (isSrOnly(el)) return false
      return rect.width > 0 && rect.height > 0
    }
    const all = Array.from(document.body.querySelectorAll<HTMLElement>('*'))
    const matches = all.filter((el) => (el.textContent || '').trim() === needle)
    const leaves = matches.filter((el) => !matches.some((other) => other !== el && el.contains(other)))
    return leaves.filter(isVisible).length
  }, target)
}

/** Playwright-роль `searchbox` — реальная accessibility-роль, а не сырой DOM-атрибут. */
export async function countSearchboxes(page: Page): Promise<number> {
  return page.getByRole('searchbox').filter({ visible: true }).count()
}

/**
 * `null` — на экране нет стабильного testID для главного CTA (метрика не
 * считается). `true` — центр CTA перекрыт другим элементом (доком и т. п.).
 */
export async function isCtaOccludedByDock(page: Page, ctaTestId: string | undefined): Promise<boolean | null> {
  if (!ctaTestId) return null
  const locator = page.locator(`[data-testid="${ctaTestId}"], [testID="${ctaTestId}"]`).first()
  if ((await locator.count()) === 0) return null
  const isTopmost = await locator.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    const hit = document.elementFromPoint(point.x, point.y)
    if (!hit) return false
    return el === hit || el.contains(hit) || hit.contains(el)
  })
  return !isTopmost
}

/**
 * #2104: зазор (px) между низом первой кнопки заглушки `ui/EmptyState`
 * (`empty-state-action`) и верхом дока, без прокрутки. `null` — на экране нет
 * заглушки с действием. Высота дока — из `--mt-dock-h` через пробный элемент
 * (переменная — `calc(...)`, `getComputedStyle` вернул бы сырую строку).
 */
export async function measureEmptyCtaDockGap(page: Page): Promise<number | null> {
  const locator = page.locator('[data-testid="empty-state-action"]').first()
  if ((await locator.count()) === 0) return null
  return locator.evaluate((el) => {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;visibility:hidden;height:var(--mt-dock-h, 0px)'
    document.body.appendChild(probe)
    const dock = probe.getBoundingClientRect().height
    probe.remove()
    return Math.round(window.innerHeight - dock - el.getBoundingClientRect().bottom)
  })
}

/**
 * #2100: видна ли бренд-строка (лого, язык, аккаунт) в верхних 120 px. На
 * вложенных экранах телефона её нет — одна строка «←»; на разделах дока есть.
 */
export async function isBrandRowVisible(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const row = document.querySelector('[data-testid="main-header-row"]')
    if (!row) return false
    const rect = row.getBoundingClientRect()
    return getComputedStyle(row).display !== 'none' && rect.height > 0 && rect.top < 120
  })
}

export type DarkBottomColorSample = BottomPixelResult & { bodyBackground: string; clipTop: number }

/** Actual compositor pixels around/below the dock, including its translucent panel. */
export async function sampleDarkBottomColor(page: Page): Promise<DarkBottomColorSample> {
  const originalScroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }))
  // The card catalog's marker is a non-scrolling wrapper. Its FlashList
  // ScrollView owns vertical scrolling (#2179); window.scrollTo alone leaves
  // the first-screen photo beneath the sample and mistakes it for underlay.
  // Select only the explicit producer-marked owner, never an arbitrary pane.
  const cards = page.locator('[data-screen-content="first"][data-testid="cards-scroll-container"]')
  const ownerLocator = cards.locator('[data-testid="right-column-scrollview"]')
  const hasCardsOwner = await cards.count() > 0
  if (hasCardsOwner) await ownerLocator.waitFor({ state: 'attached', timeout: 5000 })
  const owner = hasCardsOwner ? await ownerLocator.elementHandle() : null
  if (hasCardsOwner && !owner) throw new Error('Card catalog scroll owner unavailable')
  const originalOwnerScroll = owner ? await owner.evaluate(el => el.scrollTop) : null
  try {
    if (owner) {
      let previousMax = -1
      let consecutive = 0
      await expect.poll(async () => {
        const state = await owner.evaluate(async el => {
          if (!el.isConnected || !/auto|scroll/.test(getComputedStyle(el).overflowY)) {
            throw new Error('Card catalog scroll owner is not active')
          }
          el.scrollTop = el.scrollHeight
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
          return { top: el.scrollTop, max: Math.max(0, el.scrollHeight - el.clientHeight) }
        })
        // Virtualization can adjust measured rows while approaching the end.
        // Require two consecutive observations at the same actual max; fail
        // rather than sampling a still-visible photo when it cannot converge.
        const atBottom = Math.abs(state.top - state.max) <= 1
        consecutive = atBottom ? (state.max === previousMax ? consecutive + 1 : 1) : 0
        previousMax = state.max
        return consecutive
      }, { timeout: 5000, intervals: [100, 250, 500] }).toBeGreaterThanOrEqual(2)
    }
    const geometry = await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const el = document.querySelector('[data-testid="footer-dock-wrapper"]')
      const rect = el?.getBoundingClientRect()
      const dockVisible = !!el && !!rect && rect.height > 0 && rect.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'
      const dock = dockVisible && rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null
      const clipTop = Math.max(0, Math.floor(dock ? dock.top - 12 : innerHeight - 24))
      const bodyBackground = getComputedStyle(document.body).backgroundColor
      // Computed RGB channels are numeric; alpha is already painted in the screenshot.
      const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
      const darkSurfaceChannel = Math.max(...channels(bodyBackground), ...(el ? channels(getComputedStyle(el).backgroundColor) : []))
      return { width: innerWidth, height: innerHeight - clipTop, clipTop, bodyBackground, darkSurfaceChannel, dock }
    })
    const png = await page.screenshot({
      type: 'png', scale: 'css', fullPage: false,
    })
    // Decode the browser's PNG in a detached canvas; no transitive pngjs dependency.
    const image = await page.evaluate(async ({ base64, clipTop, width, height }) => {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      try {
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Cannot decode bottom screenshot')
        context.drawImage(bitmap, 0, 0)
        return { width, height, data: Array.from(context.getImageData(0, clipTop, width, height).data) }
      } finally {
        bitmap.close()
      }
    }, { base64: png.toString('base64'), clipTop: geometry.clipTop, width: geometry.width, height: geometry.height })
    const dock = geometry.dock ? { ...geometry.dock, top: geometry.dock.top - geometry.clipTop, bottom: geometry.dock.bottom - geometry.clipTop } : null
    return { ...classifyDarkBottomPixels(image, { dock, darkSurfaceChannel: geometry.darkSurfaceChannel }), bodyBackground: geometry.bodyBackground, clipTop: geometry.clipTop }
  } finally {
    try {
      if (owner && originalOwnerScroll !== null) {
        await owner.evaluate((el, top) => {
          if (!el.isConnected) throw new Error('Card catalog scroll owner detached')
          el.scrollTop = top
        }, originalOwnerScroll)
      }
    } finally {
      await owner?.dispose()
      await page.evaluate(({ x, y }) => window.scrollTo(x, y), originalScroll)
    }
  }
}

const INTERACTIVE_ROLES = ['button', 'link', 'checkbox', 'switch', 'tab', 'menuitem', 'searchbox', 'combobox', 'radio']

/**
 * Интерактивные элементы (по ARIA-роли или нативному тегу) без доступного
 * имени: нет `aria-label`, текста `aria-labelledby`, `title`, собственного
 * текста и `alt` вложенной картинки. Приближение accessible name computation
 * — не полная спецификация, но ловит «иконка без подписи» из #1774/#1776/#1789.
 */
export async function countUnlabeledInteractive(page: Page): Promise<number> {
  return page.evaluate((roles: string[]) => {
    function isVisible(el: Element): boolean {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return false
      const cs = getComputedStyle(el)
      return cs.display !== 'none' && cs.visibility !== 'hidden'
    }
    function hasAccessibleName(el: Element): boolean {
      const ariaLabel = (el.getAttribute('aria-label') || '').trim()
      if (ariaLabel) return true
      const labelledBy = el.getAttribute('aria-labelledby')
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() || '')
          .join(' ')
          .trim()
        if (text) return true
      }
      const title = (el.getAttribute('title') || '').trim()
      if (title) return true
      const text = (el.textContent || '').trim()
      if (text) return true
      const img = el.querySelector('img[alt]')
      if (img && (img.getAttribute('alt') || '').trim()) return true
      return false
    }
    const candidates = Array.from(document.querySelectorAll<HTMLElement>('[role], button, a[href]'))
    let count = 0
    for (const el of candidates) {
      const role = el.getAttribute('role') || (el.tagName === 'BUTTON' ? 'button' : el.tagName === 'A' ? 'link' : '')
      if (!roles.includes(role)) continue
      if (el.getAttribute('aria-hidden') === 'true') continue
      if (!isVisible(el)) continue
      if (!hasAccessibleName(el)) count += 1
    }
    return count
  }, INTERACTIVE_ROLES)
}

export type ScreenMetrics = {
  screen: string
  path: string
  viewport: string
  theme: Theme
  firstContentTopRatio: number | null
  /** #2147: (закреплённый верх + док) / высота окна, см. `measurePinnedChrome`. */
  pinnedChromeRatio: number | null
  titleOccurrences: number
  searchboxCount: number
  /** Positive DOM evidence of the resolved, unfiltered public catalog empty state. */
  publicTripsUnfilteredEmpty?: boolean
  ctaOccluded: boolean | null
  darkBottomMatchesTheme: boolean | null
  /** #2298: pixel failure coordinates and checked zone for reproducible evidence. */
  darkBottomSample?: DarkBottomColorSample | null
  unlabeledInteractive: number
  emptyCtaDockGap: number | null
  brandRowVisible: boolean
}

const RESULTS_PATH = path.join(process.cwd(), 'test-results', 'mobile-screen-budget.json')
// Каждый тест пишет свою собственную строку сюда — по одному файлу на
// (экран, вьюпорт, тема). Один файл на тест исключает гонку записи в общий
// JSON: тесты этого файла НЕ идут `mode: 'serial'` (иначе провал одного
// экрана по бюджету останавливал бы измерение всех следующих — Playwright
// пропускает остаток serial-группы после первого failure), поэтому при
// `fullyParallel: true` из `playwright.config.ts` несколько тестов вполне
// могут писать результат одновременно.
const RESULTS_DIR = path.join(process.cwd(), 'test-results', 'mobile-screen-budget-entries')

function resultKey(m: Pick<ScreenMetrics, 'screen' | 'viewport' | 'theme'>): string {
  return `${m.screen}__${m.viewport}__${m.theme}`
}

export function writeScreenResult(metrics: ScreenMetrics): void {
  fs.mkdirSync(RESULTS_DIR, { recursive: true })
  const file = path.join(RESULTS_DIR, `${resultKey(metrics)}.json`)
  fs.writeFileSync(file, JSON.stringify(metrics, null, 2))
}

/**
 * Собирает все файлы `RESULTS_DIR` в один объект и заодно перезаписывает
 * агрегат `test-results/mobile-screen-budget.json` — это и есть путь из
 * карточки #2094. Читает диск заново при каждом вызове (не кеширует),
 * поэтому безопасно вызывать и из `test.afterAll` каждой из трёх спек.
 */
export function readAllResults(): Record<string, ScreenMetrics> {
  const result: Record<string, ScreenMetrics> = {}
  let files: string[] = []
  try {
    files = fs.readdirSync(RESULTS_DIR).filter((f) => f.endsWith('.json'))
  } catch {
    files = []
  }
  for (const file of files) {
    try {
      const metrics = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, file), 'utf8')) as ScreenMetrics
      result[resultKey(metrics)] = metrics
    } catch {
      // ignore a single corrupt entry, keep the rest
    }
  }
  fs.mkdirSync(path.dirname(RESULTS_PATH), { recursive: true })
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(result, null, 2))
  return result
}

export function printResultsTable(filterScreens?: string[]): void {
  const all = readAllResults()
  const rows = Object.values(all)
    .filter((r) => !filterScreens || filterScreens.includes(r.screen))
    .sort((a, b) => (a.screen + a.viewport + a.theme).localeCompare(b.screen + b.viewport + b.theme))
  const header = [
    'screen',
    'viewport',
    'theme',
    'firstContentTop',
    'pinnedChrome',
    'titleCount',
    'searchbox',
    'ctaOccluded',
    'darkBottomOk',
    'unlabeled',
    'emptyCtaGap',
    'brandRow',
  ]
  const fmt = (r: ScreenMetrics) => [
    r.screen,
    r.viewport,
    r.theme,
    r.firstContentTopRatio == null ? 'n/a' : r.firstContentTopRatio.toFixed(3),
    r.pinnedChromeRatio == null ? 'n/a' : r.pinnedChromeRatio.toFixed(3),
    String(r.titleOccurrences),
    String(r.searchboxCount),
    r.ctaOccluded == null ? 'n/a' : String(r.ctaOccluded),
    r.darkBottomMatchesTheme == null ? 'n/a' : String(r.darkBottomMatchesTheme),
    String(r.unlabeledInteractive),
    r.emptyCtaDockGap == null ? 'n/a' : String(r.emptyCtaDockGap),
    String(r.brandRowVisible),
  ]
  const lines = [header, ...rows.map(fmt)]
  const widths = header.map((_, col) => Math.max(...lines.map((line) => String(line[col]).length)))
  const printLine = (line: (string | number)[]) =>
    line.map((cell, i) => String(cell).padEnd(widths[i])).join(' | ')
  console.log('\n[mobile-screen-budget]')
  console.log(printLine(header))
  console.log(widths.map((w) => '-'.repeat(w)).join('-|-'))
  for (const row of lines.slice(1)) {
    console.log(printLine(row))
  }
}

/**
 * Пороги — «не хуже текущего». Числа взяты замером #2094 (см. отчёт задачи и
 * §9 `docs/features/mobile-screen-shell-mock.md`); каждая карточка эпика
 * #2105 ужесточает свой порог в собственном diff. `firstContentTopRatioMax` —
 * верхняя граница (меньше = контент начинается раньше, лучше). Счётчики
 * (`titleOccurrencesMax`, `unlabeledInteractiveMax`) — тоже верхняя граница.
 * `searchboxCountExpected` — точное число видимых полей существующего поиска.
 * `ctaOccludedAllowed` — пока CTA не перекрыт нигде,
 * держим `false`; экран, где измерение вернуло `null` (нет стабильного
 * testID), в бюджет не входит и не проверяется.
 */
export type ScreenBudget = {
  firstContentTopRatioMax: number
  /**
   * #2147: верхняя граница `pinnedChromeRatio`. Задана только там, где
   * закреплённую часть держат порогом (экран прохождения квеста); у остальных
   * экранов метрика пишется в таблицу без порога.
   */
  pinnedChromeRatioMax?: number
  titleOccurrencesMax: number
  /** When set, missing copies also fail the budget. */
  titleOccurrencesMin?: number
  searchboxCountExpected: number
  /** Only /trips omits existing controls when its unfiltered catalog is empty. */
  searchboxCountWhenUnfilteredEmpty?: 0
  ctaOccludedAllowed: boolean
  /** #2298: screenshot zone must contain no light strip/underlay in dark theme. */
  darkBottomMatchesThemeExpected: boolean
  /** Map raster content may be light; container chrome is verified separately. */
  darkBottomThemeException?: string
  unlabeledInteractiveMax: number
  /** #2100: бренд-строка на телефоне — только у разделов навигации. */
  brandRowExpected: boolean
}

// Числа взяты замером #2094 (390×844 и 402×874, light/dark, локальный
// бэкенд 24.09.2026) — максимум наблюдённых значений по всем
// вьюпорт/тема-комбинациям плюс ~10% запас на дрожание измерения
// (`firstContentTopRatioMax`; счётчики — точное наблюдённое значение, для них
// запас не нужен). #2297: поиск — exact count, включая отсутствие роли (0 вместо1).
// #2298: darkBottomMatchesThemeExpected=true проверяет реальный screenshot,
// а не равенство CSS-цвета полупрозрачного дока и body.
// #2100 (03.10.2026): вложенные экраны телефона потеряли бренд-строку (−64 px),
// пороги пересняты на своём dist (critical CSS, 390×844/402×874, локальный бэк):
// максимум наблюдённого +10%. `/trips/my` 0,227 → порог 0,25 (норма макета ≤ 0,30).
// #2147, замер 04.10.2026 (luxembourg-melusina, гость, 390×844 / 402×874, все три
// состояния и обе темы одинаково): прод — закреплённый верх 199 px + док 56 =
// 0,302 / 0,292, верх задания 0,255 / 0,246 (финал +4 px); свой dist на локальном
// бэке — 165 px, 0,262 / 0,253 и 0,214 / 0,207: в локальной копии базы у квеста
// нет оценок, и строки рейтинга (34 px) в шапке нет. Пороги — по проду, тяжёлому
// реальному состоянию, с запасом в 2–4 px: блок +40 px в шапке роняет замер и на
// локальном стеке (0,262 → 0,309). #2148 и #2149 понижают их к цели §9 (≤ 0,20).
// #2149: полоса маршрута 44 px вместо полосы прогресса и ряда кружков — −15 px:
// свой dist 0,244 / 0,236 и 0,197 / 0,190 (финал 0,201 / 0,195), прод — те же
// −15 px от 199 + 56: 0,284 и 0,237 (финал 0,242). Пороги — по проду с запасом 2–5 px.
// #2148 (05.10.2026): название, (i), офлайн и «⋯» — в строке экрана, ряда меты
// (рейтинг — источник разницы прода и локальной базы) и ряда кнопок над заданием
// нет. Свой dist, все три состояния, обе темы: закреплённый верх 106 px + док 56 =
// 0,192 / 0,185, верх задания 0,145 / 0,140 (финал 0,149 / 0,144). Пороги — замер
// с запасом 4–5 px. На старте с #3902 заголовок находится в карточке,
// а подпись в строке навигации проверяется отдельно в collectMetrics.
const QUEST_RUN_BUDGET: ScreenBudget = {
  firstContentTopRatioMax: 0.155,
  pinnedChromeRatioMax: 0.197,
  titleOccurrencesMax: 1,
  searchboxCountExpected: 0,
  ctaOccludedAllowed: false,
  darkBottomMatchesThemeExpected: true,
  unlabeledInteractiveMax: 0,
  brandRowExpected: false,
}
const QUEST_INTRO_BUDGET = { ...QUEST_RUN_BUDGET, titleOccurrencesMin: 2, titleOccurrencesMax: 2 }
const QUEST_RUN_BUDGET_ENTRIES: Record<string, ScreenBudget> = {
  'quest-run-intro': QUEST_INTRO_BUDGET,
  'quest-run-intro-foreign-content': QUEST_INTRO_BUDGET,
  'quest-run-step1': QUEST_RUN_BUDGET,
  'quest-run-finale': QUEST_RUN_BUDGET,
}

export const MOBILE_SCREEN_BUDGET: Record<string, ScreenBudget> = {
  home: { firstContentTopRatioMax: 0.09, titleOccurrencesMax: 0, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: true },
  search: { firstContentTopRatioMax: 0.22, titleOccurrencesMax: 0, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: true },
  // 0,304–0,315: `/quests` рендерит «N квестов» только при `dataLoaded`
  // (`screens/tabs/QuestsContentPanel.tsx:319`) — число сдвигает высоту
  // блока над меткой. Раньше замер снимал метрику ДО прихода данных
  // (0,26–0,27) — заниженное число, не «после». `waitForContentAttached`
  // теперь ждёт `networkidle`, поэтому верное значение — то, что сейчас.
  quests: { firstContentTopRatioMax: 0.35, titleOccurrencesMax: 1, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: true },
  trips: { firstContentTopRatioMax: 0.29, titleOccurrencesMax: 1, searchboxCountExpected: 1, searchboxCountWhenUnfilteredEmpty: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  'trips-my': { firstContentTopRatioMax: 0.25, titleOccurrencesMax: 1, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  // Кнопка «Управление сериями маршрутов» над списком (#4803/#5372, 5064d9ebc): замер 24.12.2026 — 0,498.
  'profile-routes': { firstContentTopRatioMax: 0.51, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: true },
  // Над списком — поиск по сохранённым (#4485, eca5d3594) и «Коллекции» (#4486, 5064d9ebc): замер 24.12.2026 — 0,204 / 0,197.
  favorites: { firstContentTopRatioMax: 0.21, titleOccurrencesMax: 1, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  history: { firstContentTopRatioMax: 0.67, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  subscriptions: { firstContentTopRatioMax: 0.28, titleOccurrencesMax: 1, searchboxCountExpected: 1, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  settings: { firstContentTopRatioMax: 0.07, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  // Над «О проекте» — «Связаться с нами», переход к форме на первом экране (#4386, 7ff12d893): замер 24.12.2026 — 0,145.
  contact: { firstContentTopRatioMax: 0.155, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  // `/about`: метка стоит на `AboutIntroCard isPageHeading` (H1 «О проекте»)
  // — первый смысловой текстовый блок ПОСЛЕ `HeroBanner`+`StatsBanner`+
  // `CategoriesShowcase`. Три секции-баннера перед H1 — честная причина
  // ~293%, см. §9 дока и разбор в отчёте задачи.
  about: { firstContentTopRatioMax: 3.14, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
  userpoints: { firstContentTopRatioMax: 0.17, titleOccurrencesMax: 1, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, darkBottomThemeException: 'Raster map tiles can contain light terrain in the sampled zone; the themed Leaflet container before delayed/failed tiles is checked separately (#2302 p5).', unlabeledInteractiveMax: 0, brandRowExpected: false },
  // #2147: экран прохождения квеста, гость, три состояния (см. `QUEST_RUN_BUDGET`).
  ...QUEST_RUN_BUDGET_ENTRIES,
  [TRIP_PLAN_SCREEN_KEY]: { firstContentTopRatioMax: 0.60, titleOccurrencesMax: 2, searchboxCountExpected: 0, ctaOccludedAllowed: false, darkBottomMatchesThemeExpected: true, unlabeledInteractiveMax: 0, brandRowExpected: false },
}

export function assertWithinBudget(metrics: ScreenMetrics, budget: ScreenBudget): string[] {
  const failures: string[] = []
  const label = `${metrics.screen} @ ${metrics.viewport}/${metrics.theme}`
  if (metrics.firstContentTopRatio != null && metrics.firstContentTopRatio > budget.firstContentTopRatioMax) {
    failures.push(
      `${label}: firstContentTopRatio было ≤${budget.firstContentTopRatioMax}, стало ${metrics.firstContentTopRatio.toFixed(3)}`
    )
  }
  if (
    budget.pinnedChromeRatioMax != null &&
    metrics.pinnedChromeRatio != null &&
    metrics.pinnedChromeRatio > budget.pinnedChromeRatioMax
  ) {
    failures.push(
      `${label}: pinnedChromeRatio было ≤${budget.pinnedChromeRatioMax}, стало ${metrics.pinnedChromeRatio.toFixed(3)}`
    )
  }
  if (budget.titleOccurrencesMin != null && metrics.titleOccurrences < budget.titleOccurrencesMin) {
    failures.push(`${label}: titleOccurrences ожидалось ≥${budget.titleOccurrencesMin}, стало ${metrics.titleOccurrences}`)
  }
  if (metrics.titleOccurrences > budget.titleOccurrencesMax) {
    failures.push(`${label}: titleOccurrences было ≤${budget.titleOccurrencesMax}, стало ${metrics.titleOccurrences}`)
  }
  const expectedSearchboxes = metrics.screen === 'trips' && metrics.publicTripsUnfilteredEmpty === true
    ? budget.searchboxCountWhenUnfilteredEmpty ?? budget.searchboxCountExpected
    : budget.searchboxCountExpected
  if (metrics.searchboxCount !== expectedSearchboxes) {
    failures.push(`${label}: searchboxCount ожидалось ${expectedSearchboxes}, стало ${metrics.searchboxCount}`)
  }
  if (metrics.ctaOccluded != null && metrics.ctaOccluded !== budget.ctaOccludedAllowed) {
    failures.push(`${label}: ctaOccluded было ${budget.ctaOccludedAllowed}, стало ${metrics.ctaOccluded}`)
  }
  if (!budget.darkBottomThemeException && metrics.darkBottomMatchesTheme != null && metrics.darkBottomMatchesTheme !== budget.darkBottomMatchesThemeExpected) {
    failures.push(
      `${label}: darkBottomMatchesTheme было ${budget.darkBottomMatchesThemeExpected}, стало ${metrics.darkBottomMatchesTheme}`
    )
  }
  if (metrics.brandRowVisible !== budget.brandRowExpected) {
    failures.push(`${label}: brandRowVisible было ${budget.brandRowExpected}, стало ${metrics.brandRowVisible}`)
  }
  if (metrics.unlabeledInteractive > budget.unlabeledInteractiveMax) {
    failures.push(
      `${label}: unlabeledInteractive было ≤${budget.unlabeledInteractiveMax}, стало ${metrics.unlabeledInteractive}`
    )
  }
  return failures
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForContentAttached(page: Page): Promise<void> {
  // Непустая высота, а не просто "visible": список успевает смонтироваться
  // раньше, чем в него приходят данные, и "visible" проходит на нулевой
  // высоте на мгновение раньше настоящего первого кадра контента.
  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('[data-screen-content="first"]')
        return !!el && el.getBoundingClientRect().height > 0
      },
      { timeout: 30_000 }
    )
    .catch(() => null)
  // `networkidle` целится точно в «данные экрана загружены» дешевле общего
  // опроса подписи в `waitForScreenSettled`: на `/quests` счётчик «N квестов»
  // ждёт ответа API квестов, а не изменения вёрстки само по себе. Только
  // после первой навигации — смена вьюпорта/темы ниже не бьёт по сети.
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => null)
}

/**
 * Ждёт устоявшееся состояние экрана вместо фиксированной паузы: положение
 * метки контента и число видимых заголовков не меняются между двумя
 * проверками подряд (~200 мс). Ловит гонку с догружающимися данными без
 * знания о конкретных скелетонах каждого экрана — замер #2094 поймал именно
 * так «заголовок то ×1, то ×2» на `/history` и `/subscriptions`: вторая
 * секция (сводка/список) домонтируется позже первого кадра, и снятие метрик
 * до этого момента честно, но недетерминированно фиксирует переходное
 * состояние. Не `page.waitForTimeout` (гейт `guard:e2e-wait-for-timeout`
 * запрещает новые вызовы) — обычный `setTimeout` в Node-коде теста.
 */
async function waitForScreenSettled(page: Page, title: string, timeoutMs = 15_000): Promise<void> {
  const start = Date.now()
  let previousSignature: string | null = null
  let stableReads = 0
  while (Date.now() - start < timeoutMs) {
    const content = await measureFirstContentTop(page)
    const titleOccurrences = await countVisibleTitleOccurrences(page, title)
    // `document.body.scrollHeight` — не только сама метка: на `/quests`
    // счётчик «N квестов» в шапке рендерится только при `dataLoaded` и не
    // меняет ни позицию метки, ни счёт заголовка сам по себе, но раздвигает
    // высоту блока НАД меткой уже ПОСЛЕ того, как метка успела «устояться» —
    // подпись без общей высоты страницы этого не ловит (замер #2094).
    const scrollHeight = await page.evaluate(() => document.body.scrollHeight).catch(() => null)
    const signature = JSON.stringify([content?.top ?? null, content?.viewportHeight ?? null, titleOccurrences, scrollHeight])
    if (signature === previousSignature) {
      stableReads += 1
      // 2 подряд одинаковые подписи с разрывом ~150 мс — источник данных уже
      // отловлен `networkidle` в `waitForContentAttached` (один раз, после
      // навигации), здесь остаётся ловить только чисто раскладочный
      // домонтаж (скелетон → карточка) без сетевого запроса.
      if (stableReads >= 2) return
    } else {
      stableReads = 0
    }
    previousSignature = signature
    await sleep(150)
  }
}

/**
 * Переключает тему через реальную UI-кнопку (`mobile-menu-open` → лист «Ещё» →
 * `footer-more-item-theme` → `theme-toggle-<light|dark>` → закрыть кнопкой
 * `footer-more-close`) — без перезагрузки страницы (#2779: у шапки своего меню
 * нет, тема — подэкран листа). Кнопка есть в глобальной шапке на всех
 * измеряемых экранах (`mobile-dark-theme.spec.ts` подтверждает: клик обновляет
 * `html[data-theme]` сразу). Возвращает `false`, если что-то из цепочки
 * недоступно — тогда `ensureTheme` ниже перезагружает страницу с темой,
 * зашитой в `localStorage` до старта приложения.
 */
async function toggleThemeViaMenu(page: Page, theme: Theme): Promise<boolean> {
  const menuOpen = page.getByTestId('mobile-menu-open')
  if ((await menuOpen.count()) === 0) return false
  // Без контроллера листа кнопка по контракту уводит на /more (#2779, #3844).
  if (!(await waitForMoreSheetController(page).then(() => true, () => false))) return false
  await menuOpen.click().catch(() => null)
  const panel = page.getByTestId('footer-more-sheet')
  const opened = await panel
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false)
  if (!opened) return false

  await page.getByTestId('footer-more-item-theme').click().catch(() => null)
  const toggle = page.getByTestId(`theme-toggle-${theme}`)
  const toggleShown = await toggle
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false)
  if (!toggleShown) {
    await closeMobileMenu(page, panel)
    return false
  }
  await toggle.click()
  const switched = await page
    .waitForFunction(
      (value) => document.documentElement.getAttribute('data-theme') === value,
      theme,
      { timeout: 5_000 }
    )
    .then(() => true)
    .catch(() => false)
  await closeMobileMenu(page, panel)
  return switched
}

/**
 * Закрывает лист кнопкой `footer-more-close`, а НЕ кликом в центр подложки:
 * центр экрана приходится на пункт листа, и клик уводил страницу на другой
 * экран — тёмные комбинации замеряли не тот экран (#2094). Если лист всё же не
 * закрылся, пробуем Escape. Путь страницы после закрытия обязан остаться прежним.
 */
async function closeMobileMenu(page: Page, panel: Locator): Promise<void> {
  const pathBefore = new URL(page.url()).pathname
  const close = page.getByTestId('footer-more-close')
  if ((await close.count()) > 0) {
    await close.first().click().catch(() => null)
  }
  let closed = await panel
    .waitFor({ state: 'hidden', timeout: 5_000 })
    .then(() => true)
    .catch(() => false)
  if (!closed) {
    await page.keyboard.press('Escape')
    closed = await panel
      .waitFor({ state: 'hidden', timeout: 5_000 })
      .then(() => true)
      .catch(() => false)
  }
  const pathAfter = new URL(page.url()).pathname
  if (pathAfter !== pathBefore) {
    throw new Error(`mobile menu close navigated away: ${pathBefore} -> ${pathAfter}`)
  }
}

/** Меняет тему только если она реально отличается от текущей — 0 лишних кликов. */
async function ensureTheme(
  page: Page,
  theme: Theme,
  path: string,
  prepare?: (page: Page) => Promise<void>
): Promise<void> {
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme')).catch(() => null)
  if (current === theme) return
  const switchedLive = await toggleThemeViaMenu(page, theme)
  if (switchedLive) return
  await seedTheme(page, theme)
  await gotoWithRetry(page, path)
  await waitForContentAttached(page)
  // Перезагрузка сбрасывает состояние, до которого экран доводили действием.
  if (prepare) await prepare(page)
}

/** Absence of a role alone never proves the no-controls state. Uses existing producer markers. */
export function isPublicTripsUnfilteredEmpty(root: ParentNode = document): boolean {
  const catalog = root.querySelector('[data-testid="public-trips-catalog"]')
  return Boolean(catalog?.querySelector('[data-testid="public-trips-empty"]') &&
    !catalog.querySelector('[data-testid="public-trips-search"], [data-testid="public-trips-reset-empty"], [data-testid="public-trips-loading"], input, textarea'))
}

async function collectMetrics(
  page: Page,
  opts: { screenKey: string; path: string; title: string; ctaTestId?: string },
  viewport: Viewport,
  theme: Theme
): Promise<ScreenMetrics> {
  const firstContent = await measureFirstContentTop(page)
  const pinnedChrome = await measurePinnedChrome(page)
  const questIntro = opts.screenKey === 'quest-run-intro' || opts.screenKey === 'quest-run-intro-foreign-content'
  if (questIntro) {
    // #3902: у стартовой карточки один заголовок и отдельная подпись
    // в навигации. Третье совпадение текста должно нарушить бюджет.
    const heading = page.getByRole('heading', { level: 1 })
    const label = page.getByTestId('screen-header-title')
    await expect(heading).toHaveCount(1)
    await expect(page.getByTestId('quest-main-content-anchor').getByRole('heading', { level: 1 })).toHaveText(opts.title)
    await expect(heading).toBeInViewport()
    await expect(label).toHaveText(opts.title)
    await expect(label).toBeInViewport()
    await expect(label).not.toHaveAttribute('aria-level', '1')
    const firstCard = page.locator('[data-screen-content="first"]').first()
    const hint = firstCard.getByTestId('quest-offline-web-tab-hint')
    const start = firstCard.getByTestId('quest-intro-start')
    await expect(hint).toBeVisible()
    await expect(start).toBeInViewport()
    const [hintBox, startBox] = await Promise.all([hint.boundingBox(), start.boundingBox()])
    expect(hintBox).not.toBeNull()
    expect(startBox).not.toBeNull()
    expect(hintBox!.y).toBeGreaterThanOrEqual(startBox!.y + startBox!.height)
  }
  const titleOccurrences = await countVisibleTitleOccurrences(page, opts.title)
  const searchboxCount = await countSearchboxes(page)
  const publicTripsUnfilteredEmpty = opts.screenKey === 'trips'
    ? await page.getByTestId('public-trips-empty').isVisible().catch(() => false) &&
      await page.evaluate(isPublicTripsUnfilteredEmpty, undefined)
    : undefined
  const ctaOccluded = await isCtaOccludedByDock(page, opts.ctaTestId)
  const unlabeledInteractive = await countUnlabeledInteractive(page)
  const emptyCtaDockGap = await measureEmptyCtaDockGap(page)
  const brandRowVisible = await isBrandRowVisible(page)
  const darkBottom = theme === 'dark' ? await sampleDarkBottomColor(page) : null

  return {
    screen: opts.screenKey,
    path: opts.path,
    viewport: viewport.name,
    theme,
    firstContentTopRatio: firstContent?.ratio ?? null,
    pinnedChromeRatio: pinnedChrome?.ratio ?? null,
    titleOccurrences,
    searchboxCount,
    ...(publicTripsUnfilteredEmpty === undefined ? {} : { publicTripsUnfilteredEmpty }),
    ctaOccluded,
    darkBottomMatchesTheme: darkBottom ? darkBottom.matchesThemeBackground : null,
    darkBottomSample: darkBottom,
    unlabeledInteractive,
    emptyCtaDockGap,
    brandRowVisible,
  }
}

/**
 * Одна навигация на экран, все 4 комбинации (2 вьюпорта × 2 темы) поверх
 * неё: смена вьюпорта — `page.setViewportSize` (приложение слушает
 * `Dimensions`/`resize` живьём, `hooks/useResponsive.ts`), смена темы —
 * реальный клик по `ThemeToggle` (см. `toggleThemeViaMenu`). Порядок комбо
 * (v0,light)→(v1,light)→(v1,dark)→(v0,dark) — по одному изменению за шаг,
 * ни разу вьюпорт и тема не меняются одновременно. Было: 4 отдельных теста
 * с полной навигацией на комбо — на дефолтный suite (52 теста) это 7,9 мин
 * на одном воркере; после этой правки один и тот же прогон занимает 13
 * тестов с одной навигацией и кликом на экран.
 */
export async function measureScreenAllCombos(
  page: Page,
  opts: {
    screenKey: string
    path: string
    title: string
    viewports: Viewport[]
    ctaTestId?: string
    budget: ScreenBudget
    /** #2147: довести экран до измеряемого состояния после навигации. */
    prepare?: (page: Page) => Promise<void>
  }
): Promise<void> {
  if (opts.viewports.length !== 2) {
    throw new Error(`measureScreenAllCombos expects exactly 2 viewports, got ${opts.viewports.length}`)
  }
  const [v0, v1] = opts.viewports
  const combos: Array<{ viewport: Viewport; theme: Theme }> = [
    { viewport: v0, theme: 'light' },
    { viewport: v1, theme: 'light' },
    { viewport: v1, theme: 'dark' },
    { viewport: v0, theme: 'dark' },
  ]

  await page.setViewportSize({ width: v0.width, height: v0.height })
  await preacceptCookies(page)
  await seedTheme(page, 'light')
  await gotoWithRetry(page, opts.path)
  await waitForContentAttached(page)
  if (opts.prepare) await opts.prepare(page)

  const allFailures: string[] = []

  for (let index = 0; index < combos.length; index += 1) {
    const combo = combos[index]
    const previous = index > 0 ? combos[index - 1] : null

    if (!previous || previous.viewport.name !== combo.viewport.name) {
      await page.setViewportSize({ width: combo.viewport.width, height: combo.viewport.height })
    }
    if (!previous || previous.theme !== combo.theme) {
      await ensureTheme(page, combo.theme, opts.path, opts.prepare)
    }
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => null)
    await waitForScreenSettled(page, opts.title)

    const metrics = await collectMetrics(page, opts, combo.viewport, combo.theme)
    writeScreenResult(metrics)
    allFailures.push(...assertWithinBudget(metrics, opts.budget))
  }

  expect(allFailures, allFailures.join('\n')).toEqual([])
}
