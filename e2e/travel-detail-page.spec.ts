import { test, expect } from './fixtures';
import {
  FALLBACK_TRAVEL_SLUG,
  gotoWithRetry,
  mockFallbackTravelDetails,
  openFallbackTravelDetails,
  preacceptCookies,
} from './helpers/navigation';
import { viewportProfile } from './helpers/mobileProfile';
import { TRAVEL_ARTICLE_ANSWER_BUDGET } from './helpers/travelArticleAnswerBudget';

const FALLBACK_TRAVEL_NAME = 'E2E stable travel details';

async function openStableTravel(page: import('@playwright/test').Page) {
  await preacceptCookies(page);
  expect(await openFallbackTravelDetails(page), 'stable travel fixture must load').toBe(true);

  const root = page.getByTestId('travel-details-page');
  await expect(root).toBeVisible({ timeout: 30_000 });
  return root;
}

async function mockTravelError(
  page: import('@playwright/test').Page,
  slug: string,
  status: number,
  detail: string,
) {
  const handler = (route: import('@playwright/test').Route) => route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ detail }),
  });
  await page.route(`**/api/travels/resolve-slug/${slug}/**`, handler);
  await page.route(`**/travels/resolve-slug/${slug}/**`, handler);
  await page.route(`**/api/travels/by-slug/${slug}/**`, handler);
  await page.route(`**/travels/by-slug/${slug}/**`, handler);
}

test.describe('Travel details — deterministic product contracts', () => {
  test('renders the core route content and semantic main region', async ({ page }) => {
    const root = await openStableTravel(page);

    await expect(root).toHaveAttribute('role', 'main');
    await expect(page.getByRole('heading', { level: 1, name: FALLBACK_TRAVEL_NAME })).toBeVisible();

    const description = page.getByTestId('travel-details-description');
    await expect(description).toBeVisible({ timeout: 20_000 });
    await expect(description).toContainText('Тестовое описание стабильного маршрута');
  });

  test('keeps the mobile layout within the viewport and renders one author section', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openStableTravel(page);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(page.getByTestId('travel-details-author-mobile')).toHaveCount(1);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, 'travel details must not create horizontal mobile overflow').toBeLessThanOrEqual(1);
  });

  test('opens the mobile article sections as a named modal (#4382)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStableTravel(page);

    const trigger = page.getByTestId('mobile-sections-open');
    const dialog = page.getByRole('dialog', { name: 'Разделы', exact: true });
    const close = dialog.getByTestId('travel-sections-close');

    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(close).toBeFocused();
    await expect(page.locator('#root')).toHaveAttribute('inert', '');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(dialog).toBeVisible();
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('places the article heading ahead of the gallery in DOM order (#4383)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStableTravel(page);

    const heading = page.getByTestId('travel-details-title');
    const gallery = page.getByTestId('travel-details-hero');
    await expect(heading).toBeVisible();
    await expect(gallery).toBeVisible();
    expect(await heading.evaluate((node) => {
      const galleryNode = document.querySelector('[data-testid="travel-details-hero"]');
      return Boolean(galleryNode && (node.compareDocumentPosition(galleryNode) & Node.DOCUMENT_POSITION_FOLLOWING));
    })).toBe(true);
    expect((await heading.boundingBox())!.y).toBeLessThan((await gallery.boundingBox())!.y);
  });

  // #2902: a route with ≥ 2 points offers «Открыть в навигаторе» and GPX to a guest.
  test('route with two points shows the navigator and GPX actions', async ({ page }) => {
    await openStableTravel(page);
    await expect(page.getByTestId('travel-navigator-trigger')).toBeVisible();
    await expect(page.getByTestId('travel-gpx-download')).toBeVisible();
  });

  for (const width of [390, 1440]) {
    const mobile = width === 390;
    test.describe(`navigator transport mode at ${width}px`, () => {
      test.use(viewportProfile({ width, height: 900 }, mobile));

      test('passes walking only for a route in the pedestrian preset (#3592)', async ({ context, page }) => {
        await preacceptCookies(page);
        // Keep the externally requested destination in the test: no Google Maps
        // tab or network request leaves the controlled browser context.
        await context.route('https://www.google.com/**', route => route.abort());
        await page.addInitScript(() => {
          const links: string[] = [];
          Object.defineProperty(window, 'qaNavigatorLinks', { value: links });
          window.open = (url) => {
            links.push(String(url));
            return { opener: null } as Window;
          };
        });
        await page.route('**/getFiltersTravel/**', route => route.fulfill({ json: {
          categories: [
            { id: 2, name: 'Поход' }, { id: 20, name: 'Самостоятельное путешествие' },
            { id: 22, name: 'Треккинг' },
          ],
          categoryTravelAddress: [], companions: [], complexity: [], month: [],
          over_nights_stay: [], sortings: [], transports: [],
          quick_filters: [{ id: 'walking', where: { categories: [2, 21, 22] } }],
        } }));

        for (const [categories, expectedMode] of [
          [[20, 2, 22], 'walking'], [[20], 'driving'],
        ] as const) {
          // Keep the title identical so only the article's catalog metadata
          // can determine the mode. Do not change unrelated travel fixtures.
          const articleFixture = { name: FALLBACK_TRAVEL_NAME, categories: [...categories] };
          await mockFallbackTravelDetails(page, articleFixture);
          await gotoWithRetry(page, `/travels/${FALLBACK_TRAVEL_SLUG}`);
          await expect(page.getByTestId('travel-details-page')).toBeVisible();
          await expect(page.getByRole('heading', { level: 1, name: FALLBACK_TRAVEL_NAME })).toBeVisible();
          const trigger = page.getByTestId('travel-navigator-trigger');
          if (mobile) await trigger.tap();
          else await trigger.press('Enter');
          const google = page.getByTestId('travel-navigator-google');
          await expect(google).toBeVisible();
          if (mobile) await google.tap();
          else {
            // Let the menu assign focus normally; this proves the restored
            // desktop keyboard path after the mode lookup, not locator focus.
            await expect(google).toBeFocused();
            await page.keyboard.press('Enter');
          }
          const getLinks = () => page.evaluate(() => (window as Window & { qaNavigatorLinks?: string[] }).qaNavigatorLinks ?? []);
          await expect.poll(getLinks).toHaveLength(1);
          const url = new URL((await getLinks())[0]);
          expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/');
          expect(url.searchParams.get('api')).toBe('1');
          expect(url.searchParams.get('origin')).toBe('52.423894,31.01317');
          expect(url.searchParams.get('destination')).toBe('52.559742,31.179482');
          expect(url.searchParams.get('travelmode')).toBe(expectedMode);
        }
      });
    });
  }

  // #2904: mobile first screen reads h1 → meta → gallery; desktop reads
  // gallery → h1 → facts/actions. The order is a CSS media rule, so both
  // viewports share one DOM.
  test('mobile opens with the h1 and meta above the gallery, desktop order unchanged', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openStableTravel(page);

    const title = page.getByTestId('travel-details-title');
    const meta = page.getByTestId('travel-details-first-screen-meta');
    const hero = page.getByTestId('travel-details-hero');
    await expect(title).toBeVisible();
    await expect(meta).toBeVisible();
    await expect(hero).toBeVisible();

    const [titleBox, metaBox, heroBox] = await Promise.all([
      title.boundingBox(),
      meta.boundingBox(),
      hero.boundingBox(),
    ]);
    expect(titleBox && metaBox && heroBox, 'first-screen nodes must be laid out').toBeTruthy();
    expect(titleBox!.y, 'h1 must be on the mobile first screen').toBeLessThan(600);
    expect(titleBox!.y).toBeLessThan(metaBox!.y);
    expect(metaBox!.y + metaBox!.height).toBeLessThanOrEqual(heroBox!.y);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(meta).toBeHidden();
    const facts = page.getByTestId('travel-details-quick-facts');
    await expect(facts).toBeVisible();
    const [desktopTitle, desktopHero, desktopFacts] = await Promise.all([
      title.boundingBox(),
      hero.boundingBox(),
      facts.boundingBox(),
    ]);
    expect(desktopHero!.y, 'desktop keeps the gallery above the h1').toBeLessThan(desktopTitle!.y);
    expect(desktopTitle!.y, 'desktop h1 precedes the facts and actions').toBeLessThan(desktopFacts!.y);
    // The left sidebar carries the same section navigation from 1280 px.
    await expect(page.locator('[data-travel-quick-jumps="true"]').first()).toBeHidden();
  });

  // #4221: a reader from search must see the article's short answer without
  // scrolling. The longest real title wraps to five lines on a phone.
  test('mobile shows the authored facts table under the heading within the answer budget', async ({ page }) => {
    const { viewportWidthPx, viewportHeightPx, topMaxPx } = TRAVEL_ARTICLE_ANSWER_BUDGET;
    await page.setViewportSize({ width: viewportWidthPx, height: viewportHeightPx });
    await preacceptCookies(page);
    const rows = ['Вроцлав', 'Катовице', 'Краков', 'Варшава', 'Гданьск', 'Познань', 'Торунь', 'Еда']
      .map((city) => `<tr><th scope="row">${city}</th><td>20 ноября 2026 – 6 января 2027, Рынок. Вход бесплатный.</td></tr>`)
      .join('');
    await mockFallbackTravelDetails(page, {
      name: 'Рождественские ярмарки Польши 2026: Краков, Вроцлав, Катовице, Гданьск, Познань, Варшава — даты, адреса и советы',
      description: `<div class="travel-article-answer"><table><tbody>${rows}</tbody></table></div>` +
        '<p>Каждый год в конце ноября в польских городах начинают открываться рождественские ярмарки.</p>',
    });
    await gotoWithRetry(page, `/travels/${FALLBACK_TRAVEL_SLUG}`);

    const answer = page.locator('[data-travel-first-screen="heading"] [data-testid="travel-article-answer"]');
    await expect(answer).toBeVisible({ timeout: 30_000 });
    await expect(answer.getByRole('heading', { level: 2 })).toHaveText('Коротко');
    await expect(answer).toContainText('Вроцлав');
    const box = await answer.boundingBox();
    expect(box, 'answer must be laid out').toBeTruthy();
    expect(box!.y, `answer top must stay within ${topMaxPx}px`).toBeLessThanOrEqual(topMaxPx);
    // The table left the narrative: it is not repeated in the article body.
    await expect(page.getByTestId('travel-details-description').locator('table')).toHaveCount(0);
  });

  test('publishes canonical metadata and valid Schema.org JSON-LD', async ({ page }) => {
    await openStableTravel(page);

    await expect(page).toHaveTitle(new RegExp(FALLBACK_TRAVEL_NAME, 'i'));
    const canonical = page.locator('link[rel="canonical"]').first();
    await expect
      .poll(() => canonical.getAttribute('href'), { timeout: 10_000 })
      .toContain(`/travels/${FALLBACK_TRAVEL_SLUG}`);

    const jsonLdScripts = page.locator('script[type="application/ld+json"]');
    await expect.poll(() => jsonLdScripts.count(), { timeout: 10_000 }).toBeGreaterThan(0);
    const documents = await jsonLdScripts.allTextContents();
    const parsed = documents.map((document) => JSON.parse(document));
    expect(parsed.some((document) => document?.['@context'] === 'https://schema.org')).toBe(true);
  });

  test('renders an explicit not-found state for a 404 response', async ({ page }) => {
    const slug = 'e2e-missing-travel';
    await preacceptCookies(page);
    await mockTravelError(page, slug, 404, 'Not found.');

    await Promise.all([
      page.waitForResponse((response) =>
        response.status() === 404 &&
        new RegExp(`/travels/(?:resolve-slug|by-slug)/${slug}/?$`).test(new URL(response.url()).pathname),
      { timeout: 30_000 }),
      gotoWithRetry(page, `/travels/${slug}`),
    ]);

    // #3713: a missing web article has its own not-found screen with a route search link.
    const notFound = page.getByTestId('travel-not-found');
    await expect(notFound.getByRole('heading', { level: 1, name: 'Путешествие не найдено', exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Путешествие не найдено');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    const search = notFound.getByRole('link', { name: 'Перейти к поиску маршрутов', exact: true });
    await expect(search).toBeVisible();
    await expect(search).toHaveAttribute('href', '/search');
    await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toHaveCount(0);
  });

  test('recovers after a transient 503 when the user retries', async ({ page }) => {
    await preacceptCookies(page);
    await mockFallbackTravelDetails(page);

    let shouldFail = true;
    await page.route('**/api/travels/**', async (route) => {
      if (!shouldFail) {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Service unavailable' }),
      });
    });

    await gotoWithRetry(page, `/travels/${FALLBACK_TRAVEL_SLUG}`);

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Не удалось загрузить путешествие', { timeout: 30_000 });
    shouldFail = false;
    await alert.getByRole('button', { name: 'Повторить' }).click();

    await expect(page.getByTestId('travel-details-page')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1, name: FALLBACK_TRAVEL_NAME })).toBeVisible();
  });
});
