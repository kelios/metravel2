import type { BrowserContext } from '@playwright/test'
import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

// #4272: у каждой игры свой адрес `/games/<slug>`. Прямая ссылка открывает игру манифеста,
// неизвестный адрес показывает «такой игры нет», старый `/games?quiz=<тема>` уводит на адрес темы.
const revision = 'games-direct-qa'
const media = '/travel-games-media/' + revision
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: media + '/coloring.json',
  collections: [],
  decks: [{ id: 'kids', dataUrl: media + '/city.json', pdfUrl: media + '/city.pdf' }],
  quizzes: [{ id: 'poland', dataUrl: media + '/poland.json' }],
}

async function setup(context: BrowserContext) {
  await context.addInitScript(seedNecessaryConsent)
  await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
    version: 1, mode: 'explicit', locale: 'ru',
  })))
  // Каталог API пуст: занятие приходит только из манифеста.
  await context.route('**/api/games/activities/**', route => route.fulfill({ status: 404, json: { detail: 'Not found.' } }))
  await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 0, results: [] } }))
  await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: manifest }))
  await context.route('**' + media + '/coloring.json', route => route.fulfill({ json: { schemaVersion: 1, sheets: [] } }))
  await context.route('**' + media + '/city.json', route => route.fulfill({
    json: { schemaVersion: 1, id: 'kids', cards: Array.from({ length: 12 }, (_, index) => ({
      title: 'Городская карточка ' + (index + 1), body: 'Найдите деталь на прогулке.',
    })) },
  }))
  await context.route('**' + media + '/poland.json', route => route.fulfill({
    json: { schemaVersion: 1, id: 'poland', locale: 'ru', title: 'Польша: викторина', questions: Array.from({ length: 3 }, (_, index) => ({
      id: 'q' + (index + 1), prompt: 'Вопрос о Польше ' + (index + 1),
      // Содержание проходит `parseRoadQuiz`: 3–4 варианта и ссылка на источник.
      choices: [{ id: 'salt', label: 'Каменная соль' }, { id: 'iron', label: 'Железо' }, { id: 'gold', label: 'Золото' }],
      correctChoiceId: 'salt', explanation: 'Ответ для проверки игры.', sourceUrl: 'https://example.test/poland',
    })) },
  }))
}

/**
 * Кнопка целиком в окне и ничем не закрыта (#4295): ни нижним доком телефона, ни нижней полосой
 * футера на desktop. Проверка попаданием — верх и низ кнопки отдают клик ей самой.
 */
async function expectClearOfDock(page: import('@playwright/test').Page, name: string) {
  const button = page.getByRole('button', { name, exact: true })
  await expect(button).toBeVisible()
  await expect.poll(() => button.evaluate(element => {
    const box = element.getBoundingClientRect()
    if (box.top < 0 || box.bottom > window.innerHeight) return `button=${box.top}-${box.bottom} limit=${window.innerHeight}`
    const x = box.left + box.width / 2
    for (const y of [box.top + 2, box.bottom - 2]) {
      const hit = document.elementFromPoint(x, y)
      if (!hit || !element.contains(hit)) {
        const cover = hit?.closest('[data-testid]')?.getAttribute('data-testid') ?? hit?.tagName ?? 'nothing'
        return `button=${box.top}-${box.bottom} covered at ${Math.round(y)} by ${cover}`
      }
    }
    return 'clear'
  }), { timeout: 5_000 }).toBe('clear')
}

// 1366×768 — частый ноутбук: первый экран ниже, чем у 1440×900 (#4272).
for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390

  test(`@smoke a direct link opens a manifest quiz with its round action in view at ${viewport.width}px (#4272)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context)
      const page = await context.newPage()
      await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1, name: 'Польша' }).first()).toBeVisible()
      await expectClearOfDock(page, 'Играть онлайн')
      await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
      await page.getByRole('button', { name: 'Понятно', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Вопрос о Польше 1', exact: true })).toBeVisible()
      await expectClearOfDock(page, 'Каменная соль')
      await page.getByRole('button', { name: 'Каменная соль', exact: true }).click()
      await expectClearOfDock(page, 'Следующий вопрос')
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/games\/quiz-poland$/)
    } finally { await context.close() }
  })

  test(`@smoke a direct link opens a manifest deck round at ${viewport.width}px (#4272)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
    try {
      await setup(context)
      const page = await context.newPage()
      await page.goto('/games/gorodskie-sledopyty', { waitUntil: 'domcontentloaded' })
      // У колоды описание и правила длиннее, чем у викторины: кнопка всё равно на первом экране.
      await expectClearOfDock(page, 'Играть онлайн')
      await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
      await expect(page.getByTestId('walk-game-active-card')).toBeVisible()
      await expectClearOfDock(page, 'Выполнили')
    } finally { await context.close() }
  })
}

test('@smoke an unknown address shows the «no such game» marker with a way to all games at 390px (#4272)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/games/no-such-game-4272', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('game-not-found')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Такой игры нет' })).toBeVisible()
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/)
    await page.getByTestId('game-not-found').getByRole('link', { name: 'Все игры в дорогу' }).click()
    await expect(page).toHaveURL(/\/games$/)
  } finally { await context.close() }
})

test('@smoke the old quiz address replaces itself with the quiz address at 390px (#4272)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await page.goto('/games?quiz=poland', { waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL(/\/games\/quiz-poland$/)
    await expect(page.getByRole('button', { name: 'Играть онлайн', exact: true })).toBeVisible()
    // Замена, а не новая запись: «назад» ведёт туда, откуда пришли, а не снова на старый адрес.
    await page.goBack()
    await expect(page).not.toHaveURL(/quiz=poland/)
  } finally { await context.close() }
})

/**
 * #4391: адрес с заглавными буквами или чужими символами — «Такой игры нет», а не пустой экран.
 * Маршрут ставит маркер «не найдено» сам и loader не зовёт. Ошибку гидрации #418 проверяем, только
 * когда документ — оболочка страницы игры (`games/[slug].html`: локальный сервер, а на проде — после
 * выката бэкенд-карточки #4395). Пока прод-шлюз отдаёт на такой адрес общую оболочку «Страница не
 * найдена», клиент перерисовывает чужое дерево, и #418 там от фронта не зависит: тест это отмечает.
 */
const HYDRATION_ERROR = /Minified React error #418\b|Hydration failed|did not match/i

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  const mobile = viewport.width === 390
  for (const address of ['/games/Kids', '/games/QUIZ-BELARUS']) {
    test(`@smoke ${address} shows «no such game» instead of an empty screen at ${viewport.width}px (#4391)`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, mobile) })
      try {
        await setup(context)
        const page = await context.newPage()
        const hydrationErrors: string[] = []
        page.on('console', message => { if (message.type() === 'error' && HYDRATION_ERROR.test(message.text())) hydrationErrors.push(message.text()) })
        page.on('pageerror', error => { if (HYDRATION_ERROR.test(error.message)) hydrationErrors.push(error.message) })
        const loaderRequests: string[] = []
        page.on('request', request => { if (request.url().includes('/_expo/loaders/')) loaderRequests.push(request.url()) })

        const response = await page.goto(address, { waitUntil: 'domcontentloaded' })
        const documentHtml = (await response?.text()) ?? ''
        const notFound = page.getByTestId('game-not-found')
        await expect(notFound).toBeVisible()
        await expect(notFound.getByRole('heading', { level: 1, name: 'Такой игры нет' })).toBeVisible()
        await expect(notFound.getByRole('link', { name: 'Все игры в дорогу' })).toHaveAttribute('href', '/games')
        await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/)
        // Сегмент вне формата адреса loader'а не спрашивает: шлюз отдал бы на него чужую 404.
        expect(loaderRequests.filter(url => url.includes('/games/'))).toEqual([])
        // Шапка и крошка не повторяют сырой адрес (на проде шапка показывала «Kids»).
        await expect(page.getByText(address.split('/').at(-1)!, { exact: true })).toHaveCount(0)

        if (documentHtml.includes('data-testid="game-not-found"')) {
          expect(hydrationErrors, hydrationErrors.join('\n')).toEqual([])
        } else {
          test.info().annotations.push({
            type: 'depends-on',
            description: '#4395: документ — общая оболочка «Страница не найдена», а не games/[slug].html; проверка #418 пропущена',
          })
        }
      } finally { await context.close() }
    })
  }
}

// #4392: крошка — название игры, а не slug по словам («Quiz Poland»).
test('@smoke the breadcrumb of a game page names the game, not its address, at 1440px (#4392)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 1440, height: 900 }, false) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
    const bar = page.getByTestId('header-context-bar')
    await expect(bar).toContainText('Польша')
    await expect(bar).toContainText('Игры и викторины')
    await expect(bar).not.toContainText(/Quiz Poland/i)
  } finally { await context.close() }
})

// #4392: после перехода хаб → игра скринридер видит ровно один h1 (хаб скрыт, строка шапки — не h1).
test('@smoke one main heading for a screen reader after moving from the hub to a game at 390px (#4392)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const page = await context.newPage()
    await page.goto('/games', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await page.getByRole('link', { name: /Польша/ }).first().click()
    await expect(page).toHaveURL(/\/games\/quiz-poland/)
    await expect(page.getByRole('button', { name: 'Играть онлайн', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Польша')
    // Раунд: h1 — строка раунда; строка шапки остаётся подписью.
    await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
    await page.getByRole('button', { name: 'Понятно', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Вопрос о Польше 1', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  } finally { await context.close() }
})

// #4401: на хабе один h1 и на телефоне (строка шапки — подпись), и на desktop. Строку шапки
// дожидаемся явно: до её появления h1 и так один, и проверка прошла бы на раннем кадре.
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke the games hub has one main heading at ${viewport.width}px (#4401)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await setup(context)
      const page = await context.newPage()
      await page.goto('/games', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('link', { name: /Польша/ }).first()).toBeVisible()
      if (viewport.width === 390) await expect(page.getByTestId('screen-header-title')).toHaveText('Игры и занятия в поездке')
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Игры и занятия в поездке')
      await page.getByRole('button', { name: 'В машине', exact: true }).click()
      await expect(page.getByText('Найдено: 1', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Без интернета', exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: 'Малыши 3–7', exact: true }).click()
      await expect(page.getByText('Найдено: 0', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'На прогулке', exact: true })).toHaveCount(2)
      await expect(page.getByRole('button', { name: 'Распечатать', exact: true })).toHaveCount(2)
      await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click()
      await expect(page.getByText('Найдено: 2', { exact: true })).toBeVisible()

    } finally { await context.close() }
  })
}

// #4306, дефект приёмки: список каталога не ответил за 6 с (`GAMES_API_TIMEOUT_MS`), и страница,
// открытая по детали каталога, получала запись манифеста с другой меткой редакции — начатый
// раунд возвращался к первому вопросу. Содержание раунда закреплено за показом страницы.
test('@smoke a started round keeps its question when the catalog list times out after a move from the hub at 390px (#4306)', async ({ browser, baseURL }) => {
  test.setTimeout(60_000)
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const card = {
      slug: 'quiz-poland', legacy_id: 'poland', kind: 'quiz', engine: '', edition: 1, title: 'Польша', summary: '',
      content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: false, audience: [],
      age_min: null, age_max: null, players_min: 1, players_max: null, situations: [], minutes_min: null, minutes_max: null,
      works_offline: false, plays_aloud: false, quiet_mode: false, cover_url: null, cover_origin: '', print_url: null,
      print_locale: null, country_codes: ['PL'],
    }
    const payload = {
      schemaVersion: 1, id: 'poland', locale: 'ru', title: 'Польша: викторина', questions: Array.from({ length: 3 }, (_, index) => ({
        id: 'q' + (index + 1), prompt: 'Вопрос каталога ' + (index + 1),
        choices: [{ id: 'salt', label: 'Каменная соль' }, { id: 'iron', label: 'Железо' }, { id: 'gold', label: 'Золото' }],
        correctChoiceId: 'salt', explanation: 'Ответ для проверки игры.', sourceUrl: 'https://example.test/poland',
      })),
    }
    // Правила, зарегистрированные позже, проверяются первыми: деталь и медленный список — поверх `setup`.
    await context.route('**/api/games/activities/quiz-poland/?*', route => route.fulfill({ json: { ...card, payload, bindings: [] } }))
    await context.route('**/api/games/activities/?*', async route => {
      await new Promise(resolve => setTimeout(resolve, 7_000))
      await route.fulfill({ json: { count: 1, results: [card] } }).catch(() => undefined)
    })
    const page = await context.newPage()
    const listGivenUp = page.waitForEvent('requestfailed', { predicate: request => /\/api\/games\/activities\/\?/.test(request.url()), timeout: 15_000 })
    await page.goto('/games', { waitUntil: 'domcontentloaded' })
    await page.getByRole('link', { name: /Польша/ }).first().click()
    await expect(page).toHaveURL(/\/games\/quiz-poland/)
    await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
    await page.getByRole('button', { name: 'Понятно', exact: true }).click()
    await page.getByRole('button', { name: 'Железо', exact: true }).click()
    await page.getByRole('button', { name: 'Следующий вопрос' }).click()
    await expect(page.getByText('Вопрос каталога 2', { exact: true })).toBeVisible()

    await listGivenUp
    // Сброс раунда случался в ближайшей отрисовке после обрыва списка: ждём два кадра, не время.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(page.getByText(/Вопрос 1 из 3/)).toHaveCount(0)
    await expect(page.getByText('Вопрос каталога 2', { exact: true })).toBeVisible()
    await expect(page.getByText(/Вопрос 2 из 3/)).toBeVisible()
  } finally { await context.close() }
})

// #4392: «Поделиться результатом» на сайте — без метки приложения `utm_source=native`.
test('@smoke the result share link on the site carries utm_source=share, not native, at 390px (#4392)', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    await context.addInitScript(() => {
      const shared: unknown[] = []
      Object.defineProperty(window, '__gameShares', { value: shared })
      // Файл картинки «не поддерживается»: ссылка уходит в `navigator.share` текстом и адресом.
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data?: { files?: unknown }) => !data?.files })
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: unknown) => { shared.push(data) } })
    })
    const page = await context.newPage()
    await page.goto('/games/quiz-poland', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: 'Играть онлайн', exact: true }).click()
    await page.getByRole('button', { name: 'Понятно', exact: true }).click()
    for (let question = 1; question <= 3; question++) {
      await page.getByRole('button', { name: 'Каменная соль', exact: true }).click()
      await page.getByRole('button', { name: question === 3 ? 'Посмотреть результат' : 'Следующий вопрос' }).click()
    }
    await page.getByRole('button', { name: 'Поделиться результатом' }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __gameShares: unknown[] }).__gameShares.length)).toBe(1)
    const shared = await page.evaluate(() => (window as unknown as { __gameShares: { url?: string; text?: string }[] }).__gameShares[0])
    const url = new URL(shared.url ?? String(shared.text).split('\n').at(-1) ?? '')
    expect(url.pathname).toBe('/games/quiz-poland')
    expect(url.searchParams.get('utm_source')).toBe('share')
    expect(url.searchParams.get('utm_medium')).toBe('referral')
    expect(url.searchParams.get('utm_campaign')).toBe('game_quiz-poland')
  } finally { await context.close() }
})

// #4402: хаб показывает викторины манифеста сразу, а каталог отвечает позже и в своём порядке
// (на проде 20.12.2026: world, poland, belarus против belarus, poland, world у манифеста).
// Показанные карточки не меняются местами; новая игра каталога встаёт после них.
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke hub cards keep their order when the catalog answers after the manifest at ${viewport.width}px (#4402)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await setup(context)
      const quizzes = { ...manifest, decks: [], quizzes: ['belarus', 'poland', 'world'].map(id => ({ id, dataUrl: media + '/' + id + '.json' })) }
      const card = (slug: string, legacyId: string, title: string) => ({
        slug, legacy_id: legacyId, kind: 'quiz', engine: '', edition: 1, title, summary: '', content_locale: 'ru',
        source_locale: 'ru', available_locales: ['ru'], language_neutral: false, audience: [], age_min: null, age_max: null,
        players_min: 1, players_max: null, situations: [], minutes_min: null, minutes_max: null, works_offline: false,
        plays_aloud: false, quiet_mode: false, cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: [],
      })
      const catalog = [card('quiz-world', 'world', 'Мир'), card('quiz-poland', 'poland', 'Польша'), card('quiz-belarus', 'belarus', 'Беларусь'), card('viktorina-litva', '', 'Литва')]
      // Ответ каталога держим, пока тест не снимет порядок предварительного списка: ждём условие, не время.
      let release: () => void = () => undefined
      const released = new Promise<void>(resolve => { release = resolve })
      let requested: () => void = () => undefined
      const catalogRequested = new Promise<void>(resolve => { requested = resolve })
      await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: quizzes }))
      await context.route('**/api/games/activities/?*', async route => {
        requested()
        await released
        await route.fulfill({ json: { count: catalog.length, next: null, previous: null, results: catalog } }).catch(() => undefined)
      })
      const page = await context.newPage()
      // Заголовки карточек хаба по порядку; глифы иконок Feather (частная область Unicode) — не текст.
      const cardTitles = () => page.locator('a[href*="?from=catalog"]')
        .evaluateAll(links => links.map(link => (link.textContent ?? '').replace(/[\uE000-\uF8FF]/g, '').trim()))

      await page.goto('/games', { waitUntil: 'domcontentloaded' })
      await catalogRequested
      await expect.poll(cardTitles).toEqual(['Беларусь', 'Польша', 'Мир'])

      release()
      await expect(page.locator('a[href*="/games/viktorina-litva"]').first()).toBeVisible()
      expect(await cardTitles()).toEqual(['Беларусь', 'Польша', 'Мир', 'Литва'])
    } finally { await context.close() }
  })
}

// #4656: a shifted offset boundary must trigger a full bounded reload.
test('@smoke hub retries shifted catalog boundary without losing a card', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, ...viewportProfile({ width: 390, height: 844 }, true) })
  try {
    await setup(context)
    const card = (slug: string, title: string) => ({
      slug, legacy_id: '', kind: 'quiz', engine: '', edition: 1, title, summary: '',
      content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: false,
      audience: [], age_min: null, age_max: null, players_min: 1, players_max: null, situations: [],
      minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
      cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: [],
    })
    const cards = [card('drift-one', 'Первая'), card('drift-two', 'Вторая'),
      card('drift-three', 'Третья'), card('drift-four', 'Четвёртая')]
    let firstReads = 0
    let secondReads = 0
    await context.route('**/api/games/activities/?*', route => {
      const n = new URL(route.request().url()).searchParams.get('page')
      if (n === '2') {
        secondReads++
        return route.fulfill({ json: { count: 4, results: secondReads === 1 ? [cards[1], cards[2]] : cards.slice(2) } })
      }
      firstReads++
      return route.fulfill({ json: { count: 4, results: cards.slice(0, 2) } })
    })
    const page = await context.newPage()
    await page.goto('/games', { waitUntil: 'domcontentloaded' })
    for (const entry of cards) {
      await expect(page.locator('a[href*="/games/' + entry.slug + '"]')).toHaveCount(1)
    }
    expect(firstReads).toBe(2)
    expect(secondReads).toBe(2)
  } finally { await context.close() }
})
