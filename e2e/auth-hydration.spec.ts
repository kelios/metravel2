import { devices, type Locator, type Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { gotoWithRetry, mockUnavailableApi, preacceptCookies } from './helpers/navigation';
import { mobileProfile } from './helpers/mobileProfile';

const HYDRATION_ERROR = /Minified React error #418\b|Hydration failed because the server rendered/i;
const DESKTOP_VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
] as const;
const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;
const PIXEL_7 = devices['Pixel 7'];
const MOBILE_DEVICE = mobileProfile({
  viewport: MOBILE_VIEWPORT,
  deviceScaleFactor: PIXEL_7.deviceScaleFactor,
  userAgent: PIXEL_7.userAgent,
});
const AUTH_ROUTES = ['/login', '/registration'] as const;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const GOOGLE_CONFIGURED = Boolean(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim());
const GOOGLE_LOCAL_OVERRIDE =
  String(process.env.EXPO_PUBLIC_ENABLE_GOOGLE_SIGN_IN_LOCAL || '').trim().toLowerCase() === 'true';
const GOOGLE_NOT_CONFIGURED = /^(?:Google Sign-In (?:is not configured|не настроен|не настроены|не налаштований)|Logowanie Google nie jest skonfigurowane)\.$/iu;
const FACEBOOK_LOGIN_ENABLED =
  String(process.env.EXPO_PUBLIC_FACEBOOK_LOGIN_ENABLED || '').trim().toLowerCase() === 'true';
type BoundingBox = { x: number; y: number; width: number; height: number };

function collectHydrationErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    const message = String(error?.message ?? error);
    if (HYDRATION_ERROR.test(message)) errors.push(message);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (HYDRATION_ERROR.test(text)) errors.push(text);
  });
  return errors;
}

async function nextPaint(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );
}

async function expectFacebookContrast(button: Locator, route: string) {
  const ratio = await button.evaluate(node => {
    const label = Array.from(node.querySelectorAll('div,span'))
      .find(element => !element.childElementCount && element.textContent?.includes('Facebook'));
    if (!label) return null;
    const luminance = (color: string) => {
      const match = color.match(/^rgba?\(([^)]+)\)$/i);
      if (!match) throw new Error(`Unexpected computed color: ${color}`);
      const [red, green, blue] = match[1].split(',').map(Number).map(channel => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return red * 0.2126 + green * 0.7152 + blue * 0.0722;
    };
    const foreground = luminance(getComputedStyle(label).color);
    const background = luminance(getComputedStyle(node).backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(ratio ?? 0, `${route} Facebook label contrast`).toBeGreaterThanOrEqual(4.5);
}

async function waitForStableFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts?.ready;
  });
  await nextPaint(page);
}

function expectStableBox(
  before: BoundingBox,
  after: BoundingBox | null,
  label: string,
): void {
  expect(after, `${label} must remain rendered after interaction`).not.toBeNull();
  if (!after) return;

  const expectWithinOnePixel = (actual: number, expected: number, axis: string) => {
    expect(
      Math.abs(actual - expected),
      `${label} ${axis} differs by more than 1px`,
    ).toBeLessThanOrEqual(1);
  };
  expectWithinOnePixel(after.x, before.x, 'x');
  expectWithinOnePixel(after.y, before.y, 'y');
  expectWithinOnePixel(after.width, before.width, 'width');
  expectWithinOnePixel(after.height, before.height, 'height');
}

async function verifyAuthHydrationAtViewport(
  page: Page,
  viewport: { width: number; height: number },
  { resizePage = true }: { resizePage?: boolean } = {},
): Promise<void> {
  if (resizePage) await page.setViewportSize(viewport);

  await preacceptCookies(page);
  await mockUnavailableApi(page);
  const hydrationErrors = collectHydrationErrors(page);

  for (const route of AUTH_ROUTES) {
    hydrationErrors.length = 0;
    await gotoWithRetry(page, route);
    await expect(page.locator('#main-content')).toBeVisible({ timeout: 30_000 });
    await waitForStableFonts(page);

    const googleButton = page.locator('[role="button"][aria-label*="Google"]').first();
    await expect(googleButton).toBeVisible();
    const googleBox = await googleButton.boundingBox();
    expect(googleBox, `${route} Google button box at ${viewport.width}px`).not.toBeNull();
    if (!googleBox) continue;
    expect(
      googleBox.height,
      `${route} Google button height at ${viewport.width}px`,
    ).toBeGreaterThanOrEqual(44);
    expect(
      googleBox.width,
      `${route} Google button width at ${viewport.width}px`,
    ).toBeLessThanOrEqual(viewport.width);

    const facebookButton = page.getByTestId('facebook-sign-in-button');
    let facebookBox: Awaited<ReturnType<typeof facebookButton.boundingBox>> = null;
    if (FACEBOOK_LOGIN_ENABLED) {
      await expect(facebookButton).toBeVisible();
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        await expectFacebookContrast(facebookButton, route);
      }
      facebookBox = await facebookButton.boundingBox();
      expect(facebookBox, `${route} Facebook button box at ${viewport.width}px`).not.toBeNull();
      if (!facebookBox) continue;
      expect(
        facebookBox.height,
        `${route} Facebook button height at ${viewport.width}px`,
      ).toBeGreaterThanOrEqual(48);
      expect(
        facebookBox.width,
        `${route} Facebook button width at ${viewport.width}px`,
      ).toBeLessThanOrEqual(viewport.width);
      expect(
        Math.abs(facebookBox.width - googleBox.width),
        `${route} social buttons differ by at most 1px at ${viewport.width}px`,
      ).toBeLessThanOrEqual(1);
    } else {
      await expect(facebookButton).toHaveCount(0);
    }

    const hostname = new URL(page.url()).hostname;
    if (!GOOGLE_CONFIGURED) {
      // The unconfigured fallback takes precedence over hostname policy.
      await expect(googleButton).toBeDisabled();
      await expect(googleButton).toHaveText(GOOGLE_NOT_CONFIGURED);
    } else if (LOOPBACK_HOSTS.has(hostname) && !GOOGLE_LOCAL_OVERRIDE) {
      await expect(googleButton).toBeDisabled();
      await expect(googleButton).toContainText(/localhost/i);
    } else {
      await expect(googleButton).not.toContainText(/localhost/i);
    }

    await page.locator('input').first().focus();
    await nextPaint(page);
    await page.waitForTimeout(250);
    const viewportLabel = `${route} at ${viewport.width}px`;
    expectStableBox(googleBox, await googleButton.boundingBox(), `${viewportLabel} Google button`);
    if (FACEBOOK_LOGIN_ENABLED && facebookBox) {
      expectStableBox(
        facebookBox,
        await facebookButton.boundingBox(),
        `${viewportLabel} Facebook button`,
      );
    }
    expect(
      hydrationErrors,
      `${route} hydration errors at ${viewport.width}px after first interaction`,
    ).toEqual([]);
  }
}

test.describe('auth SSR hydration', () => {
  for (const viewport of DESKTOP_VIEWPORTS) {
    test(`keeps desktop social auth stable at ${viewport.width}px`, async ({ page }) => {
      await verifyAuthHydrationAtViewport(page, viewport);
    });
  }

  test.describe('mobile web', () => {
    test.use(MOBILE_DEVICE);

    test('keeps social auth stable before and after the first interaction', async ({ page }) => {
      await verifyAuthHydrationAtViewport(page, MOBILE_VIEWPORT, { resizePage: false });
    });
  });
});
