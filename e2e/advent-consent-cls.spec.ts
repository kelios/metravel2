import { test, expect } from './fixtures';
import { gotoWithRetry } from './helpers/navigation';

/**
 * #3509: экран адвента занимает ровно высоту окна. Раньше его нижний отступ
 * включал резерв плавающих плашек (`--mt-consent-h`): баннер согласия
 * появлялся после гидратации, отступ рос 56 → 170px, нижняя полоса прыгала
 * вверх и дом перестраивался (CLS 0.11 на проде). Теперь экран резервирует
 * только док, баннер ложится поверх — как на карте.
 *
 * Первый визит без сохранённого согласия: баннер обязан появиться, полоса —
 * остаться на месте. Спек только читает страницу; на проде то же проверяет
 * приёмочный замер карточки (прод-цели e2e закрыты `e2e-target-safety`).
 */
const CLS_MAX = 0.05;

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

// Две ветки экрана: до старта (отсчёт, без плашки дня) и в кампании (плашка дня над домом).
const CLOCKS = [
  { name: 'до старта, 28.11', time: '2026-11-28T10:00:00+03:00' },
  { name: 'в кампании, 05.12', time: '2026-12-05T10:00:00+03:00' },
] as const;

test.describe('@perf Advent: баннер согласия не двигает экран (#3509)', () => {
  for (const clock of CLOCKS) test(`нижняя полоса стоит на месте, CLS < 0.05 (${clock.name})`, async ({ page }) => {
    await page.clock.install({ time: new Date(clock.time) });
    await page.addInitScript(() => {
      type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean };
      const w = window as unknown as { __adventCls: number; __adventClsFlush?: () => void };
      w.__adventCls = 0;
      const add = (entries: PerformanceEntryList) => {
        for (const entry of entries as Shift[]) {
          if (!entry.hadRecentInput) w.__adventCls += entry.value;
        }
      };
      try {
        const observer = new PerformanceObserver((list) => add(list.getEntries()));
        observer.observe({ type: 'layout-shift', buffered: true });
        // Записи, ещё не отданные в колбэк, забираем синхронно перед чтением суммы.
        w.__adventClsFlush = () => add(observer.takeRecords());
      } catch {
        // no layout-shift support: the geometry assertion below still holds
      }
    });

    await gotoWithRetry(page, '/advent');
    const dockBar = page.getByTestId('advent-dock-bar');
    await expect(dockBar).toBeVisible({ timeout: 45_000 });
    const banner = page.getByTestId('consent-banner');
    // Геометрию сравниваем, только если полоса снята до баннера; иначе регрессию ловит CLS ниже.
    const bannerAlreadyShown = await banner.isVisible();
    const before = await dockBar.boundingBox();

    await expect(banner, 'первый визит без согласия: баннер должен появиться').toBeVisible({ timeout: 30_000 });
    // Баннер публикует свой резерв в --mt-consent-h уже после появления.
    await expect.poll(() => page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--mt-consent-h').trim()), { timeout: 10_000 }).not.toBe('');
    // Два кадра после публикации резерва: раскладка с ним уже применена.
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));

    const after = await dockBar.boundingBox();
    expect(before, 'advent-dock-bar без bounding box').not.toBeNull();
    if (!bannerAlreadyShown) {
      expect(after?.y, 'полоса адвента сдвинулась после появления баннера').toBeCloseTo(before!.y, 0);
    }

    const cls = await page.evaluate(() => {
      const w = window as unknown as { __adventCls: number; __adventClsFlush?: () => void };
      w.__adventClsFlush?.();
      return w.__adventCls;
    });
    expect(cls, `CLS /advent на 390×844 = ${cls.toFixed(4)}`).toBeLessThan(CLS_MAX);
  });
});
