import { test, expect } from '@playwright/test';
import { installReadOnlyTravelApi } from './helpers/readOnlyTravelApi';
import { viewportProfile } from './helpers/mobileProfile';

const { fetchLiveSha } = require('../scripts/lib/live-build-source') as {
  fetchLiveSha(origin: string): { sha: string; reason?: string };
};

// A real SSR document is required: this companion is production-smoke only.
test.beforeAll(async ({ baseURL }) => {
  const expected = process.env.ARTICLE_BODY_EXPECTED_SOURCE_SHA;
  expect(expected, 'Pass the reviewed published source SHA').toMatch(/^[a-f0-9]{40}$/);
  if (!baseURL) throw new Error('SSR body acceptance requires an explicit baseURL');
  expect(fetchLiveSha(new URL(baseURL).origin).sha).toBe(expected);
});

// #3420: кадр тела статьи запрашивается один раз за всю жизнь страницы — и
// серверным островом, и полным рендером, который его подменяет. Прод 14.11.2026,
// статья 470: первый кадр приезжал трижды — остров адресовал его своим
// построителем (`…webp?w=800`), полный рендер манифестом (`…webp?pv=2&w=800`), и
// следом тот же файл качал `<link rel=prefetch>` с `Accept` документа.
// Нужна живая статья: адрес ступени задаёт манифест бэкенда, фикстура его не несёт.
test.describe('@perf Travel Details — article body images across the server island swap', () => {
  const ARTICLE = '/travels/tour-du-mont-blanc-vokrug-monblana-za-10-dney';
  const ARTICLE_ID = 470;

  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    test(`each body image file is requested once @ ${viewport.width}`, async ({ browser, baseURL }, testInfo) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({ ...viewportProfile(viewport, viewport.width < 768), baseURL, storageState: { cookies: [], origins: [] } });
      try {
        const page = await context.newPage();
        const { unexpectedWrites } = await installReadOnlyTravelApi(context, { baseURL, travelId: ARTICLE_ID });
        await page.addInitScript(() => {
          localStorage.setItem('consent_v1', '1');
          // Статья с сотнями ресурсов: буфер по умолчанию (250) терял бы поздние записи.
          performance.setResourceTimingBufferSize(4000);
        });
        // Сетевые загрузки кадров тела по файлам; ответ из кэша (`transferSize: 0`) не загрузка.
        const readBodyImageFetches = () => page.evaluate(() => {
          const byFile: Record<string, { query: string; initiator: string; bytes: number }[]> = {};
          for (const entry of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
            if (!entry.name.includes('/travel-description-image/')) continue;
            const { pathname, search } = new URL(entry.name);
            (byFile[pathname] ??= []).push({ query: search, initiator: entry.initiatorType, bytes: entry.transferSize });
          }
          return byFile;
        });

        expect((await page.goto(ARTICLE, { waitUntil: 'load' }))?.ok()).toBe(true);
        const island = page.locator('[data-ssr-html-island="description"]');
        await expect(island, 'the article is served with the server island').toHaveCount(1);
        await expect.poll(async () => Object.keys(await readBodyImageFetches()).length, { message: 'the island loads its first frames' }).toBeGreaterThan(0);

        // Подводим первый кадр под верх экрана: прокрутка запускает подмену острова.
        await page.evaluate(() => {
          const owner = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]')!;
          const first = document.querySelector('[data-ssr-html-island="description"] img')!;
          owner.scrollTop += first.getBoundingClientRect().top - 160;
        });
        await expect(island, 'the full render replaces the island').toHaveCount(0, { timeout: 60_000 });
        await expect(page.locator('[data-testid="travel-description"] img').first()).toBeVisible();
        // Простой после загрузки: сюда попадал отложенный на idle префетч.
        await page.waitForLoadState('networkidle').catch(() => null);
        await page.waitForFunction((since) => performance.now() - since >= 3000, await page.evaluate(() => performance.now()));

        const fetches = await readBodyImageFetches();
        await testInfo.attach('body-image-fetches', { body: JSON.stringify(fetches), contentType: 'application/json' });
        const repeated = Object.entries(fetches)
          .filter(([, entries]) => new Set(entries.map((entry) => entry.query)).size > 1 || entries.filter((entry) => entry.bytes > 0).length > 1)
          .map(([pathname, entries]) => ({ file: pathname.split('/').pop(), entries }));

        expect(Object.keys(fetches).length, 'body frames were requested').toBeGreaterThan(0);
        expect(repeated, `body image files downloaded more than once: ${JSON.stringify(repeated)}`).toEqual([]);
        expect(await page.locator('link[rel="prefetch"][as="image"]').count()).toBe(0);
        expect(unexpectedWrites).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
});


// #4435: on an actual long SSR article the complete island was already ~29k
// px high, yet the outer description occupied just 400px before any reader
// scroll. This compares real offscreen flow, without hydration or image bytes.
test.describe('@perf Travel details — initial SSR description flow', () => {
  const ARTICLE = '/travels/zabroshennye-usadby-i-zamki-belarusi-38-mest';
  for (const viewport of [{ width: 390, height: 844 }, { width: 1366, height: 900 }]) {
    test(`reserves the actual article island instead of a CSS intrinsic estimate @ ${viewport.width}`, async ({ browser, baseURL }, testInfo) => {
      const context = await browser.newContext({ ...viewportProfile(viewport, viewport.width < 768), baseURL,
        javaScriptEnabled: false, storageState: { cookies: [], origins: [] } });
      try {
        // Preserve the actual SSR markup and styles, but do not require any
        // image decode to establish the already-rendered island's dimensions.
        await context.route('**/*', route => route.request().resourceType() === 'image' ? route.abort() : route.continue());
        const page = await context.newPage();
        const expected = process.env.ARTICLE_BODY_EXPECTED_SOURCE_SHA;
        expect(fetchLiveSha(new URL(baseURL!).origin).sha).toBe(expected);
        expect((await page.goto(ARTICLE, { waitUntil: 'load' }))?.ok()).toBe(true);
        const result = await page.evaluate(async () => {
          await document.fonts.ready;
          const owner = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]');
          const description = document.querySelector<HTMLElement>('[data-testid="travel-details-description"]');
          const island = description?.querySelector<HTMLElement>('[data-ssr-html-island="description"]');
          if (!owner || !description || !island) throw new Error('Expected the actual canonical article SSR island');
          const style = getComputedStyle(description);
          const outer = description.getBoundingClientRect();
          const body = island.getBoundingClientRect();
          return { outer: outer.height, body: body.height, images: island.querySelectorAll('img').length,
            contentVisibility: style.contentVisibility, intrinsic: style.containIntrinsicSize, scrollTop: owner.scrollTop };
        });
        await testInfo.attach('ssr-description-flow', { body: JSON.stringify(result), contentType: 'application/json' });
        expect(result.scrollTop).toBe(0);
        expect(result.images).toBeGreaterThan(10);
        expect(result.body).toBeGreaterThan(1000);
        expect(result.contentVisibility).not.toBe('auto');
        expect(result.intrinsic).not.toContain('400px');
        expect(result.outer).toBeGreaterThanOrEqual(result.body - 1);
        expect(fetchLiveSha(new URL(baseURL!).origin).sha).toBe(expected);
      } finally { await context.close(); }
    });
  }
});

// #4433: genuine cold article navigation, no reader scrolling or user input.
test.describe('@perf Travel details — no initial mobile body layout shift', () => {
  for (const [travelId, slug] of [[544, 'tropa-vedm-v-gartse-kak-proiti-hexenstieg'], [201, 'nesvizh-i-mir-rasstoianie-i-marshrut-na-dva-dnia']] as const) {
    test(`article ${travelId} CLS ≤ 0.01 during the first 3 seconds`, async ({ browser, baseURL }, testInfo) => {
      const context = await browser.newContext({ ...viewportProfile({ width: 390, height: 844 }, true), baseURL, storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
      try {
        // Guest, actual public resource reads; suppress metrics/other third-party calls.
        await context.route('**/*', route => {
          const request = route.request();
          const url = new URL(request.url());
          return !['GET', 'HEAD'].includes(request.method()) || url.origin !== new URL(baseURL!).origin
            || /analytics|gtag|collect|telemetry|sentry|metrics|clarity|events/i.test(url.pathname)
            ? route.abort() : route.continue();
        });
        const page = await context.newPage();
        await page.addInitScript(() => {
          const entries: { value: number; time: number; sources: string[] }[] = [];
          Object.defineProperty(window, '__initialBodyShifts', { value: entries });
          new PerformanceObserver(list => {
            for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
              if (!entry.hadRecentInput && entry.startTime <= 3000) entries.push({
                value: entry.value, time: entry.startTime,
                sources: (entry.sources ?? []).map(source => source.node instanceof Element ? source.node.getAttribute('data-testid') ?? source.node.tagName : ''),
              });
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        expect((await page.goto(`/travels/${slug}`, { waitUntil: 'domcontentloaded' }))?.ok()).toBe(true);
        await page.waitForFunction(() => performance.now() > 3200);
        const result = await page.evaluate(() => {
          const owner = document.querySelector<HTMLElement>('[data-testid="travel-details-scroll"]');
          const body = document.querySelector<HTMLElement>('[data-testid="travel-details-description"]');
          const shifts = (window as unknown as { __initialBodyShifts: { value: number }[] }).__initialBodyShifts;
          return { scrollTop: owner?.scrollTop, bodyHeight: body?.getBoundingClientRect().height, images: body?.querySelectorAll('img').length, shifts, cls: shifts.reduce((sum, entry) => sum + entry.value, 0) };
        });
        await testInfo.attach('initial-cls', { body: JSON.stringify(result), contentType: 'application/json' });
        expect(result.scrollTop).toBe(0);
        expect(result.bodyHeight).toBeGreaterThan(0);
        expect(result.images).toBeGreaterThan(0);
        expect(result.cls).toBeLessThanOrEqual(0.01);
      } finally { await context.close(); }
    });
  }
});
