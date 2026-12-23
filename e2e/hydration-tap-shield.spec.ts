import { devices } from '@playwright/test';

import { expect, test } from './fixtures';
import { mobileProfile } from './helpers/mobileProfile';
import { preacceptCookies } from './helpers/navigation';

/**
 * #3467: раннее нажатие настоящим касанием. React не гидратирует страницу внутри
 * события ввода, а действие выполняется ровно один раз.
 *
 * Скорость машины не важна: считаем коммиты React, случившиеся, пока браузер
 * обрабатывает доверенное событие (`window.event`), и повторы нажатия.
 */
type Stats = { commitsInInput: number; earlyTap: boolean; replays: number; clicks: number };

const pixel = devices['Pixel 7'];
test.use(mobileProfile({ viewport: pixel.viewport, deviceScaleFactor: pixel.deviceScaleFactor }));

async function openWithProbe(page: import('@playwright/test').Page) {
  await preacceptCookies(page);
  await page.addInitScript(() => {
    const stats = { commitsInInput: 0, earlyTap: false, replays: 0, clicks: 0 };
    (window as any).__shield = stats;
    let container = '';
    const serverMarkup = (target: EventTarget | null) => {
      const root = document.getElementById('root') as any;
      if (!root) return false;
      container ||= Object.keys(root).find((key) => key.startsWith('__reactContainer$')) ?? '';
      if (!container) return false;
      if (root[container].stateNode.current.memoizedState.isDehydrated) return true;
      return !Object.keys(target as Element).some((key) => key.startsWith('__reactFiber$'));
    };
    window.addEventListener('pointerdown', (event) => {
      if (event.isTrusted) stats.earlyTap = serverMarkup(event.target);
    }, true);
    window.addEventListener('click', (event) => {
      if (event.isTrusted) stats.clicks += 1;
      else stats.replays += 1;
    }, true);
    (window as any).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      isDisabled: false,
      supportsFiber: true,
      renderers: new Map(),
      inject() { return 1; },
      checkDCE() {},
      onScheduleFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      onCommitFiberRoot() {
        const type = window.event?.isTrusted ? window.event.type : '';
        if (/^(pointer|mouse|touch|click)/.test(type)) stats.commitsInInput += 1;
      },
    };
  });
  // Замедление держит окно гидратации открытым секунды: касание попадает в него на любой машине.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await page.goto('/about', { waitUntil: 'commit' });
  await page.locator('[data-testid="footer-item-home"]').waitFor({ state: 'attached' });
  // Ждём именно окно гидратации: корень уже у React, но ещё не закоммичен.
  await page.waitForFunction(() => {
    const root = document.getElementById('root') as any;
    return !!root && Object.keys(root).some((key) => key.startsWith('__reactContainer$'));
  }, null, { polling: 'raf', timeout: 30_000 });
  return cdp;
}

const readStats = (page: import('@playwright/test').Page): Promise<Stats> =>
  page.evaluate(() => (window as any).__shield);

/** `locator.tap` ждал бы стабильности элемента и пропустил окно. */
async function tapNow(page: import('@playwright/test').Page, testId: string) {
  const viewport = page.viewportSize()!;
  // Док прижат к низу экрана, пять равных ячеек; геометрию до гидратации не спрашиваем.
  const cell = { 'footer-item-home': 0, 'footer-item-more': 4 }[testId]!;
  await page.touchscreen.tap((viewport.width / 5) * (cell + 0.5), viewport.height - 30);
}

test.describe('@perf hydration: early tap is replayed outside the input event (#3467)', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== 'chromium', 'CPU throttling needs CDP');
  });

  test('dock link: no hydration inside the tap, one navigation', async ({ page }) => {
    await openWithProbe(page);
    await tapNow(page, 'footer-item-home');
    await expect(page).toHaveURL(/\/search/, { timeout: 30_000 });
    const stats = await readStats(page);
    test.info().annotations.push({ type: 'shield', description: JSON.stringify(stats) });
    expect(stats).toEqual({ earlyTap: true, commitsInInput: 0, clicks: 1, replays: 1 });
  });

  test('scroll started before hydration does not hydrate or press anything', async ({ page }) => {
    const cdp = await openWithProbe(page);
    await cdp.send('Input.synthesizeScrollGesture', { x: 200, y: 500, yDistance: -300, speed: 2000, gestureSourceType: 'touch' });
    const stats = await readStats(page);
    test.info().annotations.push({ type: 'shield', description: JSON.stringify(stats) });
    expect(stats).toEqual({ earlyTap: true, commitsInInput: 0, clicks: 0, replays: 0 });
    expect(page.url()).toContain('/about');
  });

  test('tap after hydration goes straight to React', async ({ page }) => {
    await openWithProbe(page);
    // Ключ файбера появляется на узле до коммита, поэтому ждём сам коммит: корень и все границы гидратированы.
    await page.waitForFunction(() => {
      const root = document.getElementById('root') as any;
      const key = Object.keys(root).find((name) => name.startsWith('__reactContainer$'))!;
      const current = root[key].stateNode.current;
      if (current.memoizedState.isDehydrated) return false;
      const stack = [current];
      while (stack.length) {
        const fiber = stack.pop();
        if ((fiber.tag === 13 || fiber.tag === 31) && fiber.memoizedState?.dehydrated) return false;
        for (let child = fiber.child; child; child = child.sibling) stack.push(child);
      }
      return true;
    }, null, { timeout: 30_000 });
    await tapNow(page, 'footer-item-home');
    await expect(page).toHaveURL(/\/search/, { timeout: 30_000 });
    expect(await readStats(page)).toMatchObject({ clicks: 1, replays: 0 });
  });
});
