import { expect, test } from './fixtures';
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth';
import { gotoWithRetry, preacceptCookies } from './helpers/navigation';

async function setupFakeSubscriptionsPage(page: import('@playwright/test').Page, paginate = false, extraAuthors = 0) {
  await ensureAuthedStorageFallback(page, { userId: '1', userName: 'E2E User' });
  await mockFakeAuthApis(page);

  const recentStamp = new Date(Date.now() - 2 * 86400_000).toISOString();
  const results = [
    {
      user: 42,
      display_name: 'Siarhey',
      avatar_url: null,
      travels_total: 3,
      latest_published_at: recentStamp,
      travels_preview: [
        { id: 101, slug: 'plane-trip', name: 'Краков. Полёт на планере' },
        { id: 102, slug: 'exam-trip', name: 'Экзамен по маршруту' },
        { id: 103, slug: 'third-trip', name: 'Третий маршрут' },
      ],
    },
    { user: 43, display_name: 'Anna Nowak', avatar_url: null, travels_total: 0, travels_preview: [], latest_published_at: null },
    { user: 44, display_name: 'Ivan Test', avatar_url: null, travels_total: 0, travels_preview: [], latest_published_at: null },
  ];
  for (let index = 0; index < extraAuthors; index++) {
    results.push({
      user: 100 + index,
      display_name: `Дополнительная подписка ${index + 1}`,
      avatar_url: null,
      travels_total: 0,
      latest_published_at: null,
      travels_preview: [],
    });
  }
  const requestedPages: number[] = [];
  const requests: Array<{ ordering: string | null; since: string | null; owner: string | undefined }> = [];
  let malformedLatest = false;
  let perAuthorTravelReads = 0;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/api/travels/' && url.searchParams.has('user_id')) {
      perAuthorTravelReads += 1;
    }
  });
  await page.route('**/api/user/subscriptions/?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (route.request().method() !== 'GET' || params.get('view') !== 'compact') return route.continue();
    const pageNumber = Number(params.get('page'));
    const ordering = params.get('ordering'), since = params.get('published_since');
    const owner = route.request().headers()['x-metravel-expected-owner'];
    const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization, Cookie, X-MeTravel-Expected-Owner' };
    requests.push({ ordering, since, owner });
    if (owner !== '1') return route.fulfill({ status: 409, headers, json: { code: 'session_owner_mismatch' } });
    if (!['default', 'publication_desc', 'name_asc'].includes(ordering ?? '')) {
      return route.fulfill({ status: 400, headers, json: { detail: 'Invalid ordering' } });
    }
    requestedPages.push(pageNumber);
    const entries = paginate ? [...results, { user: 45, display_name: 'Second page', avatar_url: null, travels_total: 0, travels_preview: [], latest_published_at: null }] : [...results];
    const filtered = since === null ? entries : entries.filter(row =>
      row.latest_published_at !== null && Date.parse(row.latest_published_at) >= Date.parse(since));
    if (ordering === 'name_asc') filtered.sort((a, b) => a.display_name.localeCompare(b.display_name, 'en') || a.user - b.user);
    if (ordering === 'publication_desc') filtered.sort((a, b) => (Date.parse(b.latest_published_at ?? '') || 0) - (Date.parse(a.latest_published_at ?? '') || 0) || a.user - b.user);
    // Preserve the original small first/second page fixture, with sorting/filtering
    // applied BEFORE the cut, just like the actual scoped endpoint.
    const firstPageSize = results.length;
    const returned = paginate ? filtered.slice((pageNumber - 1) * firstPageSize, pageNumber * firstPageSize) : filtered;
    const next = paginate && pageNumber * firstPageSize < filtered.length
      ? '/api/user/subscriptions/?view=compact&page=' + (pageNumber + 1) + '&page_size=20' : null;
    return route.fulfill({
      headers,
      json: {
        count: filtered.length,
        next,
        previous: null,
        results: malformedLatest ? returned.map(({ latest_published_at: _missing, ...row }) => row) : returned,
      },
    });
  });

  await page.route('**/api/user/subscribers/?*', (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    return route.fulfill({ json: { count: 0, next: null, previous: null, results: [] } });
  });
  await preacceptCookies(page);
  return { requestedPages, requests, setMalformedLatest: (value: boolean) => { malformedLatest = value; }, perAuthorTravelReads: () => perAuthorTravelReads };
}

test.describe('Subscriptions @smoke', () => {
  test('shows the login prompt to a guest', async ({ page }) => {
    await page.context().clearCookies();
    await page.addInitScript(() => {
      window.localStorage.removeItem('secure_userToken');
      window.localStorage.removeItem('secure_refreshToken');
      window.localStorage.removeItem('userId');
      window.localStorage.removeItem('userName');
    });
    await preacceptCookies(page);

    await gotoWithRetry(page, '/subscriptions');

    await expect(page.getByText('Войдите в аккаунт', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
  });

  test('switches tabs and filters the deterministic subscriptions list', async ({ page }) => {
    await setupFakeSubscriptionsPage(page);
    await gotoWithRetry(page, '/subscriptions');

    const subscriptionsTab = page.getByRole('tab', { name: 'Подписки' });
    const subscribersTab = page.getByRole('tab', { name: 'Подписчики' });
    await expect(subscriptionsTab).toBeVisible();
    await expect(subscribersTab).toBeVisible();
    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible();
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeVisible();

    const search = page.getByLabel('Поиск по подпискам');
    await search.fill('Anna');
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeVisible();
    await expect(page.getByText('Siarhey', { exact: true })).toBeHidden();
    await search.fill('missing-author');
    await expect(page.getByText('Ничего не найдено', { exact: true })).toBeVisible();

    await subscribersTab.click();
    await expect(page.getByText('У вас пока нет подписчиков', { exact: true })).toBeVisible();
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeHidden();
  });

  test('can find an author on an explicitly loaded second page', async ({ page }) => {
    const { requestedPages, perAuthorTravelReads } = await setupFakeSubscriptionsPage(page, true);
    await gotoWithRetry(page, '/subscriptions');
    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible();
    expect(requestedPages).toEqual([1]);

    await page.getByLabel('Поиск по подпискам').fill('Second page');
    await expect(page.getByText('Ничего не найдено', { exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Показать ещё' }).click();
    await expect(page.getByText('Second page', { exact: true })).toBeVisible();
    expect(requestedPages).toEqual([1, 2]);
    expect(perAuthorTravelReads()).toBe(0);
  });

  test('sends scoped ordering and fixed recent cutoff; rejects a malformed receipt', async ({ page }) => {
    const tracker = await setupFakeSubscriptionsPage(page);
    tracker.setMalformedLatest(true);
    await gotoWithRetry(page, '/subscriptions');
    await expect(page.getByText('Не удалось загрузить список', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Siarhey', { exact: true })).toHaveCount(0);
    tracker.setMalformedLatest(false);
    await page.getByRole('button', { name: 'Повторить', exact: true }).click();
    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'По имени', exact: true }).click();
    await expect.poll(() => tracker.requests.at(-1)).toEqual({ ordering: 'name_asc', since: null, owner: '1' });
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Последние публикации', exact: true }).click();
    await expect.poll(() => tracker.requests.at(-1)).toEqual({ ordering: 'publication_desc', since: null, owner: '1' });
    await page.getByRole('button', { name: 'Только обновления за 30 дней', exact: true }).click();
    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible();
    await expect(page.getByText('Anna Nowak', { exact: true })).toHaveCount(0);
    const recent = tracker.requests.at(-1)!;
    expect(recent.ordering).toBe('publication_desc');
    expect(recent.owner).toBe('1');
    expect(Number.isFinite(Date.parse(recent.since ?? ''))).toBe(true);
    expect(Math.abs(Date.now() - Date.parse(recent.since!) - 30 * 86400_000)).toBeLessThan(60_000);
    await page.getByRole('button', { name: 'Только обновления за 30 дней', exact: true }).click();
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeVisible();
  });

  test('compact subscription filters leave one searchbox and retain active ordering on collapse', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const tracker = await setupFakeSubscriptionsPage(page);
    await gotoWithRetry(page, '/subscriptions');
    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible();
    const toggle = page.getByTestId('subscriptions-filter-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('searchbox')).toHaveCount(1);
    const order = page.getByRole('button', { name: 'По имени', exact: true });
    await expect(order).toHaveCount(0);
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await toggle.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    const tablist = page.getByRole('tablist').first();
    const initialHeight = (await tablist.boundingBox())!.height;
    await toggle.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await order.click();
    await expect.poll(() => tracker.requests.at(-1)).toEqual({ ordering: 'name_asc', since: null, owner: '1' });
    await expect(page.getByText('Anna Nowak', { exact: true })).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(order).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('searchbox')).toHaveCount(1);
    expect((await tablist.boundingBox())!.height).toBe(initialHeight);
    expect(tracker.requests.at(-1)?.ordering).toBe('name_asc');
    await toggle.click();
    await expect(order).toHaveAttribute('aria-pressed', 'true');
  });

  test('keeps the mobile travel rail horizontally scrollable without blocking vertical scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Three short cards can fit without overflow, depending on browser fonts.
    // Add enough authors to make vertical scrolling a deterministic prerequisite.
    await setupFakeSubscriptionsPage(page, false, 9);
    await gotoWithRetry(page, '/subscriptions');

    await expect(page.getByText('Siarhey', { exact: true })).toBeVisible({ timeout: 20_000 });
    const rail = page.getByTestId('subscription-travels-rail').first();
    await expect(rail).toBeVisible();

    const readScroll = () => rail.evaluate((node) => {
      const element = node as HTMLElement;
      const firstCard = element.querySelector('[data-testid*="tab-travel-card"]') as HTMLElement | null;
      let scrollParent: HTMLElement | null = element.parentElement;
      while (scrollParent && scrollParent !== document.body) {
        if (/^(auto|scroll)$/.test(getComputedStyle(scrollParent).overflowY)
          && scrollParent.scrollHeight > scrollParent.clientHeight + 1) break;
        scrollParent = scrollParent.parentElement;
      }
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: window.getComputedStyle(element).overflowX,
        touchAction: window.getComputedStyle(element).touchAction,
        firstCardTouchAction: firstCard ? window.getComputedStyle(firstCard).touchAction : null,
        hasVerticalScrollParent: Boolean(scrollParent && scrollParent !== document.body),
        scrollLeft: element.scrollLeft,
        scrollTop: scrollParent?.scrollTop ?? -1,
      };
    });

    const metrics = await readScroll();
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    expect(metrics.overflowX).toMatch(/auto|scroll/);
    expect(metrics.touchAction).toContain('pan-x');
    expect(metrics.firstCardTouchAction).not.toBe('pan-y');
    expect(metrics.hasVerticalScrollParent).toBe(true);

    await rail.hover();
    const before = await readScroll();
    await page.mouse.wheel(120, 0);
    await expect.poll(async () => (await readScroll()).scrollLeft).toBeGreaterThan(before.scrollLeft);
    await page.mouse.wheel(0, 160);
    await expect.poll(async () => (await readScroll()).scrollTop).toBeGreaterThan(before.scrollTop);
  });
});
