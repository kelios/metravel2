import { test, expect, type Browser, type TestInfo } from '@playwright/test';
import { installReadOnlyTravelApi } from './readOnlyTravelApi';
import { viewportProfile } from './mobileProfile';
import { hideRecommendationsBanner, seedNecessaryConsent } from './storage';

// #4418: серверный остров тела статьи подменяется полным рендером, когда остров
// касается экрана. Читатель, пролиставший сразу к концу текста, оказывается ниже
// всего тела: любая разница высот острова и полного рендера сдвигает экран
// целиком. Прод 20.12.2026, статья 201 на 390×844: +1075 px, CLS 0,89 в 3 из
// 10 холодных прогонов — абзацы «фото + подпись» без разделения и рамок кадра.
// 544 — группы фото, обтекание и встраивания YouTube/Instagram;
// 470 — 251 фото и смешанный GPX ниже текста.
const ARTICLES = [
  { path: '/travels/nesvizh-i-mir-rasstoianie-i-marshrut-na-dva-dnia', id: 201 },
  { path: '/travels/tropa-vedm-v-gartse-kak-proiti-hexenstieg', id: 544 },
  { path: '/travels/tour-du-mont-blanc-vokrug-monblana-za-10-dney', id: 470 },
] as const;
const SAMPLES = 2;
// Жест «бросок к концу»: шаг почти в два экрана раз в 50 мс, как у пробы прода.
const FLING_STEP_PX = 2000;
const FLING_STEP_MS = 50;
// Конец текста — над низом экрана: читатель уже под всем телом статьи.
const BELOW_TEXT_PX = 100;
const SWAP_HEIGHT_TOLERANCE_PX = 1;
// Сдвиг, записанный в кадре подмены; посторонние сдвиги страницы гейт не меряет.
const SWAP_SHIFT_BUDGET = 0.01;
// Запись layout-shift кадра подмены приходит с отметкой этого кадра или следующего.
const SWAP_WINDOW_MS = 100;
// Полный рендер — ленивый чанк. Пока он задержан, остров стоит, и бросок
// гарантированно уводит читателя под всё тело до подмены.
const STABLE_CONTENT_CHUNK = /\/StableContent-[0-9a-f]+\.js(?:\?|$)/;

type Frame = { time: number; island: boolean; height: number; top: number; scroll: number };
type Shift = { value: number; time: number; hadRecentInput: boolean; sources: (string | null)[] };
type Observation = { supported: boolean; frames: Frame[]; shifts: Shift[] };
type ObservedWindow = Window & { __travelIslandSwap?: Observation };

export async function assertTravelIslandSwapCls(
  { browser, baseURL }: { browser: Browser; baseURL: string | undefined },
  testInfo: TestInfo,
) {
  test.setTimeout(120_000 * ARTICLES.length * SAMPLES);
  const viewport = { width: 390, height: 844 };
  const results = [];
  for (const article of ARTICLES) for (let sample = 1; sample <= SAMPLES; sample++) {
    const context = await browser.newContext({ ...viewportProfile(viewport, true), baseURL, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(`${error.name}: ${error.message}`));
    const { unexpectedWrites: writes } = await installReadOnlyTravelApi(context, { baseURL, travelId: article.id });
    await page.addInitScript(seedNecessaryConsent);
    await page.addInitScript(hideRecommendationsBanner);
    await page.addInitScript(() => {
      const state: Observation = {
        supported: typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('layout-shift'),
        frames: [], shifts: [],
      };
      (window as ObservedWindow).__travelIslandSwap = state;
      // Every frame where the body is attached: the swap frame pair is read from here.
      const sample = (time: number) => {
        const body = document.querySelector('[data-testid="travel-description"]');
        const owner = document.querySelector('[data-testid="travel-details-scroll"]');
        if (body && owner) {
          const rect = body.getBoundingClientRect();
          // Only the article body's island: the insight blocks have islands of their own.
          const island = Boolean(body.querySelector('[data-ssr-html-island="description"]'));
          state.frames.push({ time, island, height: rect.height, top: rect.top, scroll: owner.scrollTop });
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      if (!state.supported) return;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node: Node | null }[] })[]) {
          state.shifts.push({
            value: entry.value, time: entry.startTime, hadRecentInput: entry.hadRecentInput,
            sources: (entry.sources ?? []).map(source => source.node instanceof Element
              ? source.node.closest('[data-testid]')?.getAttribute('data-testid') ?? null
              : null),
          });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    });
    // Окна жеста и наблюдения метрики, а не ожидание готовности элемента.
    const observeWindow = async (duration: number) => {
      const since = await page.evaluate(() => performance.now());
      await page.waitForFunction(({ since, duration }) => performance.now() - since >= duration, { since, duration });
    };
    let releaseRenderer: () => void = () => {};
    const rendererHeld = new Promise<void>(resolve => { releaseRenderer = resolve; });
    let rendererRequested = false;
    await page.route(STABLE_CONTENT_CHUNK, async route => {
      rendererRequested = true;
      await rendererHeld;
      await route.continue();
    });
    // The first `travel-description` is the article body; insight blocks follow it.
    const hasBodyIsland = () => Boolean(document.querySelector('[data-testid="travel-description"]')
      ?.querySelector('[data-ssr-html-island="description"]'));
    let observation: Observation | null = null, failure: string | null = null, reachedBelowText = false;
    try {
      expect((await page.goto(article.path, { waitUntil: 'load' }))?.ok()).toBe(true);
      await page.waitForFunction(hasBodyIsland, undefined, { timeout: 30_000 });
      for (let step = 0; step < 200 && !reachedBelowText; step++) {
        reachedBelowText = await page.evaluate(({ step, below }) => {
          const owner = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]')!;
          const body = document.querySelector('[data-testid="travel-description"]')!;
          if (body.getBoundingClientRect().bottom < owner.getBoundingClientRect().bottom - below) return true;
          owner.scrollTop += step;
          return false;
        }, { step: FLING_STEP_PX, below: BELOW_TEXT_PX });
        if (!reachedBelowText) await observeWindow(FLING_STEP_MS);
      }
      releaseRenderer();
      await page.waitForFunction(() => !document.querySelector('[data-testid="travel-description"]')
        ?.querySelector('[data-ssr-html-island="description"]'), undefined, { timeout: 60_000 });
      await observeWindow(1500);
      observation = await page.evaluate(() => (window as ObservedWindow).__travelIslandSwap ?? null);
    } catch (error) {
      failure = error instanceof Error ? `${error.name}: ${error.message}` : 'runtime-failure';
      observation = await page.evaluate(() => (window as ObservedWindow).__travelIslandSwap ?? null).catch(() => null);
    } finally {
      releaseRenderer();
      await context.close();
    }
    const frames = observation?.frames ?? [];
    const swapAt = frames.findIndex((frame, index) => index > 0 && frames[index - 1].island && !frame.island);
    const before = swapAt > 0 ? frames[swapAt - 1] : null;
    const after = swapAt > 0 ? frames[swapAt] : null;
    // Подмена должна застать читателя под текстом, иначе прогон её не проверил.
    const readerBelowText = Boolean(before && before.top + before.height < viewport.height - BELOW_TEXT_PX);
    const shifts = (observation?.shifts ?? []).filter(entry => !entry.hadRecentInput);
    const inSwapFrame = (entry: Shift) => Boolean(before && after && entry.time >= before.time && entry.time <= after.time + SWAP_WINDOW_MS);
    const swapShift = shifts.filter(inSwapFrame).reduce((sum, entry) => sum + entry.value, 0);
    // Сдвиги вне кадра подмены — в отчёт, не в вердикт.
    const cumulative = shifts.reduce((sum, entry) => sum + entry.value, 0);
    const swapDelta = before && after ? after.height - before.height : null;
    results.push({
      article: article.id, sample, failure, errors, writes, rendererRequested, reachedBelowText, readerBelowText,
      swapDelta, swapShift, cumulative, before, after,
      shifts: shifts.filter(entry => entry.value > 0.001),
      pass: !failure && observation?.supported === true && rendererRequested && readerBelowText && swapDelta !== null &&
        Math.abs(swapDelta) <= SWAP_HEIGHT_TOLERANCE_PX && swapShift <= SWAP_SHIFT_BUDGET && errors.length === 0 && writes.length === 0,
    });
  }
  await testInfo.attach('travel-island-swap-cls390-raw', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
  expect(results).toHaveLength(SAMPLES * ARTICLES.length);
  expect(results.filter(result => !result.pass).map(result => ({
    article: result.article, sample: result.sample, failure: result.failure, rendererRequested: result.rendererRequested,
    readerBelowText: result.readerBelowText, swapDelta: result.swapDelta, swapShift: result.swapShift,
    shifts: result.shifts, errors: result.errors, writes: result.writes,
  }))).toEqual([]);
}
