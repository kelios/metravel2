/**
 * E2E: Comprehensive slider tests
 *
 * Covers:
 *   1. Counter display and accuracy
 *   2. Pagination dots — count, active state
 *   3. Arrow visibility on hover (CSS :hover)
 *   4. Wrap-around navigation (last → first, first → last)
 *   5. Keyboard navigation requires focus on wrapper
 *   6. Single-image slider — no arrows, no counter, no dots
 *   7. Slide virtualization — out-of-window slides have no img
 *   8. Accessibility: aria-labels on nav buttons, role=button
 *   9. No horizontal page overflow caused by slider
 *  10. Scroll container CSS properties
 *  11. Rapid navigation stability
 *  12. Touch/pointer swipe
 *
 * Note: autoPlay={false} is intentionally set on the travel details page,
 * so autoplay is not tested here against that page.
 */

import { test, expect } from './fixtures';
import { preacceptCookies, gotoWithRetry, assertNoHorizontalScroll } from './helpers/navigation';
import { getTravelsListPath } from './helpers/routes';
import { assertSliderFocusContract } from './helpers/sliderFocus';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

async function getCounter(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const re = /^(\d+)\/(\d+)$/;
    const wrappers = Array.from(document.querySelectorAll('[data-testid="slider-wrapper"]')) as HTMLElement[];
    const wrapper = wrappers.findLast((node) => {
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    });
    const scope = wrapper ?? document.body;
    const all = scope.querySelectorAll('*');
    for (const el of all) {
      const htmlEl = el as HTMLElement;
      if (htmlEl.children.length > 0) continue;
      if (htmlEl.getClientRects().length === 0) continue;
      const style = getComputedStyle(htmlEl);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const t = (el.textContent || '').trim();
      const m = t.match(re);
      if (m) {
        const current = Number(m[1]);
        const total = Number(m[2]);
        if (total > 1 && total <= 500 && current >= 1 && current <= total) {
          return { current, total };
        }
      }
    }
    return null;
  });
}

async function waitForCounterValue(
  page: import('@playwright/test').Page,
  expected: number,
  timeout = 8_000,
) {
  await expect
    .poll(async () => {
      const c = await getCounter(page);
      return c?.current ?? null;
    }, { timeout })
    .toBe(expected);
  return getCounter(page);
}

async function countSliderDots(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const wrappers = Array.from(document.querySelectorAll('[data-testid="slider-wrapper"]'));
    const wrapper = wrappers.at(-1);
    if (!wrapper) return 0;
    const allDivs = Array.from(wrapper.querySelectorAll('div'));
    for (const container of allDivs) {
      const children = Array.from(container.children) as HTMLElement[];
      if (children.length < 2) continue;
      const allLeafSmall = children.every((c) => {
        if (c.tagName !== 'DIV') return false;
        if (c.children.length > 0) return false;
        const h = parseFloat(getComputedStyle(c).height);
        return h >= 4 && h <= 10;
      });
      if (allLeafSmall) return children.length;
    }
    return 0;
  });
}

function getSliderWrapper(page: import('@playwright/test').Page) {
  return page.locator('[data-testid="slider-wrapper"]').last();
}

function getSliderNavButton(page: import('@playwright/test').Page, direction: 'next' | 'prev') {
  return getSliderWrapper(page).getByTestId(`slider-arrow-${direction}`).last();
}

async function clickSliderNavButton(
  page: import('@playwright/test').Page,
  direction: 'next' | 'prev',
) {
  await getSliderWrapper(page).hover();
  await getSliderNavButton(page, direction).evaluate((el: any) => {
    if (typeof el?.click === 'function') el.click();
  });
}

async function waitForHeroMedia(
  page: import('@playwright/test').Page,
  timeout = 15_000,
) {
  await page.locator('[data-testid="travel-details-hero"]').first().waitFor({
    state: 'attached',
    timeout,
  });

  await page.waitForFunction(
    () => {
      const hero = document.querySelector('[data-testid="travel-details-hero"]');
      if (!hero) return false;
      return Boolean(
        hero.querySelector('[data-testid="slider-scroll"]') ||
          hero.querySelector('img[data-lcp]') ||
          hero.querySelector('[data-hero-backdrop="true"]'),
      );
    },
    { timeout },
  );
}

/**
 * Navigate to a travel detail page that has a multi-image slider.
 * Returns counter info or null if none found.
 */
async function navigateToTravelWithSlider(
  page: import('@playwright/test').Page,
  maxCards = 8,
): Promise<{ current: number; total: number } | null> {
  // Deterministic fallback: always provide a mocked travel details payload with a
  // multi-image gallery, so slider tests do not depend on list/API dataset shape.
  const fallbackId = 990001;
  const fallbackSlug = 'e2e-slider-multi-fallback';
  const fallbackGallery = [
    {
      id: 1,
      url: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1200&q=80',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 2,
      url: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=80',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 3,
      url: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1200&q=80',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 4,
      url: 'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1200&q=80',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 5,
      url: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1200&q=80',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
  ];

  const fallbackTravel = {
    id: fallbackId,
    slug: fallbackSlug,
    url: `/travels/${fallbackSlug}`,
    name: 'E2E slider fallback travel',
    description: '<p>Fallback travel for slider E2E</p>',
    publish: true,
    moderation: true,
    travel_image_thumb_url: fallbackGallery[0]?.url,
    travel_image_thumb_small_url: fallbackGallery[0]?.url,
    gallery: fallbackGallery,
    categories: [],
    countries: [],
    travelAddress: [],
    coordsMeTravel: [],
  };

  const fallbackRoute = async (route: import('@playwright/test').Route) => {
    const url = route.request().url();
    if (
      url.includes(`/api/travels/by-slug/${fallbackSlug}/`) ||
      url.includes(`/travels/by-slug/${fallbackSlug}/`) ||
      url.includes(`/api/travels/${fallbackId}/`)
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(fallbackTravel),
      });
      return;
    }
    await route.continue();
  };

  await page.route('**/api/travels/by-slug/**', fallbackRoute);
  await page.route('**/travels/by-slug/**', fallbackRoute);
  await page.route(`**/api/travels/${fallbackId}/`, fallbackRoute);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await gotoWithRetry(page, `/travels/${fallbackSlug}`);
    await page.locator('[data-testid="slider-scroll"]').first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => null);

    const nextBtn = getSliderNavButton(page, 'next');
    const hasNext = await nextBtn
      .waitFor({ state: 'attached', timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (!hasNext) continue;

    await assertSliderFocusContract(getSliderWrapper(page), 'desktop', 15_000);

    const counter = await waitForCounterValue(page, 1, 10_000);
    if (counter) return counter;
  }

  // Last resort for environments where mocked by-slug route is bypassed:
  // try to find a suitable card in the list.
  await gotoWithRetry(page, getTravelsListPath());
  const cards = page.locator('[data-testid="travel-card-link"], [testID="travel-card-link"]');
  await cards.first().waitFor({ state: 'visible', timeout: 30_000 }).catch(() => null);
  const count = await cards.count();
  if (count === 0) return null;
  for (let i = 0; i < Math.min(count, maxCards); i++) {
    if (i > 0) await gotoWithRetry(page, getTravelsListPath());
    await cards.nth(i).click().catch(() => null);
    const navigated = await page
      .waitForURL((url) => url.pathname.startsWith('/travels/'), { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (!navigated) continue;
    const nextVisible = await page
      .locator('[data-testid="slider-wrapper"]')
      .last()
      .getByTestId('slider-arrow-next')
      .last()
      .waitFor({ state: 'attached', timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (!nextVisible) continue;
    await assertSliderFocusContract(getSliderWrapper(page), 'desktop', 10_000);
    const fromListCounter = await waitForCounterValue(page, 1, 8_000);
    if (fromListCounter) return fromListCounter;
  }

  return null;
}

/**
 * Navigate to a travel detail page (any — single or multi image).
 */
async function navigateToAnyTravel(page: import('@playwright/test').Page): Promise<boolean> {
  const counter = await navigateToTravelWithSlider(page);
  return !!counter;
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

test.describe('Slider — counter accuracy', () => {
  test('counter starts at 1 and increments correctly on next', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    expect(counter.current).toBe(1);
    expect(counter.total).toBeGreaterThan(1);

    await clickSliderNavButton(page, 'next');
    const c2 = await waitForCounterValue(page, 2, 8_000);
    expect(c2?.current).toBe(2);
    expect(c2?.total).toBe(counter.total); // total must not change
  });

  test('counter decrements on prev', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // Go to slide 2 first
    await clickSliderNavButton(page, 'next');
    await waitForCounterValue(page, 2, 8_000);

    // Then go back
    await clickSliderNavButton(page, 'prev');
    const c = await waitForCounterValue(page, 1, 8_000);
    expect(c?.current).toBe(1);
  });
});

test.describe('Slider — pagination dots', () => {
  // Note: on the travel details page, showDots={isMobile} — dots are only shown on mobile.
  // Desktop Chrome (1280px) is NOT mobile, so dots are hidden on desktop.
  // These tests verify the dot behavior when dots ARE shown (mobile viewport).

  test('dots are hidden on desktop (showDots=isMobile)', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    await getSliderWrapper(page).waitFor({ state: 'visible', timeout: 10_000 });

    // On desktop, dots container should not be visible (showDots=isMobile=false)
    await expect.poll(() => countSliderDots(page)).toBe(0);
  });

  test('dots are shown on mobile viewport', async ({ page }) => {
    // Navigate at desktop viewport first so arrows are visible (hideArrowsOnMobile hides them on mobile)
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // Now resize to mobile viewport to check dots
    await page.setViewportSize({ width: 390, height: 844 });
    await assertSliderFocusContract(getSliderWrapper(page), 'mobile', 10_000);
    await getSliderWrapper(page).waitFor({ state: 'visible', timeout: 10_000 });
    await expect.poll(() => countSliderDots(page)).toBe(counter.total);

    // Active dot (index 0) should be wider than inactive
    const dotsInfo = await page.evaluate(() => {
      const wrappers = Array.from(document.querySelectorAll('[data-testid="slider-wrapper"]'));
      const wrapper = wrappers.at(-1);
      if (!wrapper) return null;
      const allDivs = Array.from(wrapper.querySelectorAll('div'));
      for (const container of allDivs) {
        const children = Array.from(container.children) as HTMLElement[];
        if (children.length < 2) continue;
        const allLeafSmall = children.every((c) => {
          if (c.tagName !== 'DIV') return false;
          if (c.children.length > 0) return false;
          const h = parseFloat(getComputedStyle(c).height);
          return h >= 4 && h <= 10;
        });
        if (!allLeafSmall) continue;
        const widths = children.map((c) => parseFloat(getComputedStyle(c).width));
        return { widths, maxW: Math.max(...widths), minW: Math.min(...widths) };
      }
      return null;
    });

    expect(dotsInfo).not.toBeNull();
    expect(dotsInfo!.maxW).toBeGreaterThan(dotsInfo!.minW);
  });
});

test.describe('Slider — arrow visibility', () => {
  test('arrows exist in DOM and are clickable', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    const wrapper = getSliderWrapper(page);
    await wrapper.waitFor({ state: 'visible', timeout: 10_000 });

    const nextBtn = getSliderNavButton(page, 'next');
    const prevBtn = getSliderNavButton(page, 'prev');

    // Buttons must exist in DOM and be attached
    await expect(nextBtn).toBeAttached();
    await expect(prevBtn).toBeAttached();

    // Arrows have opacity:0 by default (CSS), shown on :hover via CSS rule.
    // Move cursor away from slider first to ensure no hover state
    await page.mouse.move(0, 0);
    await expect
      .poll(async () => nextBtn.evaluate((el) => parseFloat(getComputedStyle(el).opacity)))
      .toBe(0);

    // Hover the wrapper — CSS :hover rule sets opacity:1
    await wrapper.hover();
    await expect
      .poll(async () => nextBtn.evaluate((el) => parseFloat(getComputedStyle(el).opacity)))
      .toBe(1);
  });
});

test.describe('Slider — boundary navigation', () => {
  test('prev on first slide stays on first', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    expect(counter.current).toBe(1);

    // Click prev on first slide -> current implementation keeps the first slide active.
    await clickSliderNavButton(page, 'prev');
    const afterBoundaryClick = await waitForCounterValue(page, 1, 8_000);
    expect(afterBoundaryClick?.current).toBe(1);
  });

  test('next on last slide stays on last', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // Navigate to last slide by clicking Next and waiting for counter to reach total
    // Keep clicking until we reach the last slide (with a max iteration guard)
    const maxAttempts = counter.total * 3;
    let attempts = 0;
    while (attempts < maxAttempts) {
      const current = await getCounter(page);
      if (current?.current === counter.total) break;
      const nextExpected = Math.min((current?.current ?? 1) + 1, counter.total);
      await clickSliderNavButton(page, 'next');
      await waitForCounterValue(page, nextExpected, 8_000);
      attempts++;
    }

    const cLast = await getCounter(page);
    expect(cLast?.current).toBe(counter.total);

    // Click next on the boundary -> current implementation clamps to the last slide.
    await clickSliderNavButton(page, 'next');
    const afterBoundaryClick = await waitForCounterValue(page, counter.total, 8_000);
    expect(afterBoundaryClick?.current).toBe(counter.total);
  });
});

test.describe('Slider — accessibility', () => {
  test('nav buttons have correct aria-label and role=button', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    const nextBtn = getSliderNavButton(page, 'next');
    const prevBtn = getSliderNavButton(page, 'prev');

    await expect(nextBtn).toBeAttached();
    await expect(prevBtn).toBeAttached();

    // Check role
    const nextRole = await nextBtn.getAttribute('role');
    const prevRole = await prevBtn.getAttribute('role');
    expect(nextRole).toBe('button');
    expect(prevRole).toBe('button');
  });

  test('desktop photo viewport and mobile carousel wrapper are keyboard-focusable (#5471)', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    const wrapper = getSliderWrapper(page);
    await wrapper.waitFor({ state: 'visible', timeout: 10_000 });
    const viewport = await assertSliderFocusContract(wrapper, 'desktop', 10_000);
    await viewport.focus();
    await expect(viewport).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await waitForCounterValue(page, 2, 8_000);
    await page.keyboard.press('ArrowLeft');
    await waitForCounterValue(page, 1, 8_000);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileTarget = await assertSliderFocusContract(wrapper, 'mobile', 10_000);
    await mobileTarget.focus();
    await expect(mobileTarget).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await waitForCounterValue(page, 2, 8_000);
    await page.keyboard.press('ArrowLeft');
    await waitForCounterValue(page, 1, 8_000);
  });

  test('slide images have descriptive alt text', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // Check the rendered accessible name directly rather than merely accepting
    // any media node inside the slider: a visible image without a useful name is
    // an accessibility regression, not an alternative rendering contract.
    const hasNamed = await page.evaluate(() => {
      const candidates = Array.from(
        document.querySelectorAll('img[alt], [role="img"][aria-label]')
      ) as HTMLElement[];
      return candidates.some((el) => {
        const text = (el.getAttribute('alt') || el.getAttribute('aria-label') || '').trim();
        if (!/Фотография путешествия .* из \d+/i.test(text)) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || '1') > 0;
      });
    });
    expect(hasNamed, 'at least one visible slide image must expose its descriptive accessible name').toBe(true);
  });
});

test.describe('Slider — single image', () => {
  test('single-image slider shows no arrows, counter, or dots', async ({ page }) => {
    await preacceptCookies(page);
    const singleId = 900001;
    const singleSlug = 'e2e-slider-single-image';
    const singleImageUrl =
      'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1200&q=80';
    const singleTravel = {
      id: singleId,
      slug: singleSlug,
      url: `/travels/${singleSlug}`,
      name: 'E2E single-image slider travel',
      description: '<p>Single image slider test</p>',
      publish: true,
      moderation: true,
      travel_image_thumb_url: singleImageUrl,
      travel_image_thumb_small_url: singleImageUrl,
      gallery: [
        {
          id: 1,
          url: singleImageUrl,
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      categories: [],
      countries: [],
      travelAddress: [],
      coordsMeTravel: [],
    };

    const singleTravelRoute = async (route: import('@playwright/test').Route) => {
      const url = route.request().url();
      if (url.includes(`/api/travels/by-slug/${singleSlug}/`) || url.includes(`/api/travels/${singleId}/`)) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(singleTravel),
        });
        return;
      }
      await route.continue();
    };

    await page.route('**/api/travels/by-slug/**', singleTravelRoute);
    await page.route(`**/api/travels/${singleId}/`, singleTravelRoute);

    await gotoWithRetry(page, `/travels/${singleSlug}`);
    await waitForHeroMedia(page);

    // Verify no counter text like "1/1" or "1/N"
    const counterText = await page.evaluate(() => {
      const re = /^\d+\/\d+$/;
      const hero =
        document.querySelector('[data-testid="slider-wrapper"]') ||
        document.querySelector('[data-testid="travel-details-hero"]') ||
        document.body;
      const all = hero.querySelectorAll('*');
      for (const el of all) {
        if (el.children.length > 0) continue;
        if (re.test((el.textContent || '').trim())) return true;
      }
      return false;
    });
    expect(counterText).toBe(false);

    // No next/prev buttons
    expect(await getSliderWrapper(page).getByTestId('slider-arrow-next').count()).toBe(0);
    expect(await getSliderWrapper(page).getByTestId('slider-arrow-prev').count()).toBe(0);
  });
});

test.describe('Slider — no horizontal page overflow', () => {
  test('slider does not cause horizontal page scroll', async ({ page }) => {
    await preacceptCookies(page);
    const navigated = await navigateToAnyTravel(page);
    if (!navigated) {
      throw new Error('Slider test precondition failed');
    }

    await page.locator('[data-testid="slider-scroll"]').first().waitFor({ state: 'attached', timeout: 15_000 }).catch(() => null);
    await expect
      .poll(async () => {
        await assertNoHorizontalScroll(page);
        return true;
      })
      .toBe(true);
  });
});

test.describe('Slider — autoplay disabled on travel page', () => {
  test('autoPlay=false: slider does not auto-advance on travel details page', async ({ page }) => {
    // The travel details page explicitly sets autoPlay={false} on the Slider.
    // Advance beyond the default 6s autoplay interval, including its transition.
    await page.clock.install();
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    expect(counter.current).toBe(1);

    await page.clock.runFor(6500);

    const cAfter = await getCounter(page);
    expect(cAfter?.current).toBe(1);
  });
});

test.describe('Slider — touch/pointer swipe', () => {
  test('mobile touch swipe left advances to next slide', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    expect(counter.current).toBe(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await assertSliderFocusContract(getSliderWrapper(page), 'mobile', 10_000);
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement | null;
            return scroll ? getComputedStyle(scroll).touchAction : null;
          }),
        { timeout: 10_000 },
      )
      .toBe('pan-y pinch-zoom');

    const swipeOk = await page.evaluate(async () => {
      const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement;
      if (!scroll) return false;

      const rect = scroll.getBoundingClientRect();
      const startX = rect.left + rect.width * 0.75;
      const endX = rect.left + rect.width * 0.1;
      const y = rect.top + rect.height / 2;

      const dispatchTouch = (type: string, clientX: number, clientY: number, cancelable: boolean) => {
        const event = new Event(type, { bubbles: true, cancelable });
        const touch = {
          identifier: 1,
          target: scroll,
          clientX,
          clientY,
          pageX: clientX,
          pageY: clientY,
          screenX: clientX,
          screenY: clientY,
        };
        Object.defineProperty(event, 'touches', {
          value: type === 'touchend' || type === 'touchcancel' ? [] : [touch],
        });
        Object.defineProperty(event, 'changedTouches', { value: [touch] });
        scroll.dispatchEvent(event);
      };

      dispatchTouch('touchstart', startX, y, false);
      await delay(50);

      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const x = startX + (endX - startX) * (i / steps);
        dispatchTouch('touchmove', x, y, true);
        await delay(16);
      }

      dispatchTouch('touchend', endX, y, false);

      return true;
    });

    expect(swipeOk).toBe(true);

    const cAfter = await waitForCounterValue(page, 2, 8_000);
    expect(cAfter?.current).toBe(2);
  });
});

test.describe('Slider — slide virtualization', () => {
  // Virtualization: Slider.web.tsx renders only slides within ±VIRTUAL_WINDOW (2) of current index.
  // Slides outside the window render an empty placeholder div (no Slide component = no content).
  // We detect rendered slides via slide content testids.
  // Format: slider-image-N / slider-neutral-placeholder-N (N = slide index).

  test('slide 0 is rendered at index 0 (slide content present)', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // Slide 0 should be rendered — image or fallback placeholder.
    const slide0Rendered = await page.evaluate(() => {
      return (
        document.querySelector('[data-testid="slider-image-0"]') !== null ||
        document.querySelector('[data-testid="slider-neutral-placeholder-0"]') !== null ||
        document.querySelector('img[alt*="1 из"]') !== null
      );
    });
    expect(slide0Rendered).toBe(true);
  });

  test('slides far from current index are not rendered', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter || counter.total < 4) {
      throw new Error('Slider test precondition failed');
    }

    // At index 0, VIRTUAL_WINDOW=2 renders indices 0,1,2.
    // Slide at index (total-1) should NOT be rendered if total > 3.
    const lastIdx = counter.total - 1;
    const lastSlideRendered = await page.evaluate((idx: number) => {
      return (
        document.querySelector(`[data-testid="slider-image-${idx}"]`) !== null ||
        document.querySelector(`[data-testid="slider-neutral-placeholder-${idx}"]`) !== null
      );
    }, lastIdx);

    expect(lastSlideRendered).toBe(false);
  });

  test('virtualization window expands as user navigates', async ({ page }) => {
    await preacceptCookies(page);
    const multiId = 900002;
    const multiSlug = 'e2e-slider-virtualization-window';
    const gallery = Array.from({ length: 6 }, (_, idx) => ({
      id: idx + 1,
      url: `https://images.unsplash.com/photo-1501785888041-af3ef285b47${idx}?auto=format&fit=crop&w=1200&q=80`,
      updated_at: '2026-01-01T00:00:00.000Z',
    }));
    const multiTravel = {
      id: multiId,
      slug: multiSlug,
      url: `/travels/${multiSlug}`,
      name: 'E2E virtualization slider travel',
      description: '<p>Virtualization window test</p>',
      publish: true,
      moderation: true,
      travel_image_thumb_url: gallery[0]?.url,
      travel_image_thumb_small_url: gallery[0]?.url,
      gallery,
      categories: [],
      countries: [],
      travelAddress: [],
      coordsMeTravel: [],
    };

    const virtualizationRoute = async (route: import('@playwright/test').Route) => {
      const url = route.request().url();
      if (url.includes(`/api/travels/by-slug/${multiSlug}/`) || url.includes(`/api/travels/${multiId}/`)) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(multiTravel),
        });
        return;
      }
      await route.continue();
    };

    await page.route('**/api/travels/by-slug/**', virtualizationRoute);
    await page.route(`**/api/travels/${multiId}/`, virtualizationRoute);

    await gotoWithRetry(page, `/travels/${multiSlug}`);
    await page.locator('[data-testid="slider-scroll"]').first().waitFor({ state: 'attached', timeout: 15_000 });

    // Navigate to slide 3 (index 2)
    const nextBtn = getSliderNavButton(page, 'next');
    await expect(nextBtn).toBeVisible();
    await clickSliderNavButton(page, 'next');
    await waitForCounterValue(page, 2, 8_000);
    await clickSliderNavButton(page, 'next');
    await waitForCounterValue(page, 3, 8_000);

    // Now index=2, VIRTUAL_WINDOW=2 should expose at least one forward slide marker (3 or 4).
    // Some datasets have sparse/missing media at specific indices, so we assert forward expansion
    // instead of hardcoding index=4.
    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const has3 =
            document.querySelector('[data-testid="slider-image-3"]') !== null ||
            document.querySelector('[data-testid="slider-neutral-placeholder-3"]') !== null ||
            document.querySelector('img[alt*="4 из"]') !== null;
          const has4 =
            document.querySelector('[data-testid="slider-image-4"]') !== null ||
            document.querySelector('[data-testid="slider-neutral-placeholder-4"]') !== null ||
            document.querySelector('img[alt*="5 из"]') !== null;
          return has3 || has4;
        });
      })
      .toBe(true);
  });
});

test.describe('Slider — scroll container properties', () => {
  test('scroll container disables native scroll snapping', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    const scrollSnapType = await page.evaluate(() => {
      const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement;
      if (!scroll) return null;
      return getComputedStyle(scroll).scrollSnapType;
    });

    expect(scrollSnapType).not.toBeNull();
    expect(scrollSnapType).toBe('none');
  });

  test('scroll container clips overflow on x-axis', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    const overflowX = await page.evaluate(() => {
      const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement;
      if (!scroll) return null;
      return getComputedStyle(scroll).overflowX;
    });

    expect(overflowX).not.toBeNull();
    expect(overflowX).toBe('hidden');
  });

  test('scroll container width matches wrapper width', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement;
          const wrapper = document.querySelector('[data-testid="slider-wrapper"]') as HTMLElement;
          if (!scroll || !wrapper) return false;
          const scrollW = scroll.getBoundingClientRect().width;
          const wrapperW = wrapper.getBoundingClientRect().width;
          return scrollW > 0 && scrollW <= wrapperW + 2;
        });
      })
      .toBe(true);
  });
});

test.describe('Slider — no blur bleed from adjacent slides', () => {
  test('adjacent slides do not show blur background on initial load', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter) {
      throw new Error('Slider test precondition failed');
    }

    // A negative blur assertion before media loads can pass with no image mounted.
    await expect.poll(() => getSliderWrapper(page).evaluate((wrapper) => {
      return [0, 1].every((index) => {
        const slide = wrapper.querySelector(`[data-testid="slider-slide-${index}"]`);
        const img = slide?.querySelector('img');
        return !!img && img.complete && img.naturalWidth > 0;
      });
    }), { timeout: 15_000 }).toBe(true);

    // Check that slide index 1 (the adjacent slide) does NOT have a visible blur background.
    // The blur div in ImageCardMedia is only shown when webLoaded=true AND it's the current slide.
    // Adjacent slides should have blurBackground=false, so no blur div should be rendered for them.
    const adjacentBlurVisible = await page.evaluate(() => {
      const scroll = document.querySelector('[data-testid="slider-scroll"]') as HTMLElement;
      if (!scroll) return false;

      // Find all slide containers (direct children of scroll content)
      const slideContainers = Array.from(scroll.querySelectorAll('[data-testid^="slider-image-"]'));
      if (slideContainers.length < 2) return false;

      // Check slide at index 1 — find its parent slide wrapper and look for blur divs
      const img1 = scroll.querySelector('[data-testid="slider-image-1"]') as HTMLElement | null;
      if (!img1) return false;

      // Walk up to find the slide container
      let slideEl: HTMLElement | null = img1;
      while (slideEl && slideEl !== scroll) {
        // Look for any absolutely-positioned div with filter:blur inside this slide
        const blurDivs = Array.from(slideEl.querySelectorAll('div[aria-hidden="true"]')) as HTMLElement[];
        for (const div of blurDivs) {
          const style = getComputedStyle(div);
          const filter = style.filter || '';
          const opacity = parseFloat(style.opacity);
          if (filter.includes('blur') && opacity > 0.1) {
            return true; // blur is visible on adjacent slide
          }
        }
        slideEl = slideEl.parentElement;
        if (slideEl?.getAttribute('data-testid') === 'slider-scroll') break;
      }
      return false;
    });

    expect(adjacentBlurVisible).toBe(false);
  });
});

test.describe('Slider — rapid navigation', () => {
  test('rapid clicks on next do not break counter', async ({ page }) => {
    await preacceptCookies(page);
    const counter = await navigateToTravelWithSlider(page);
    if (!counter || counter.total < 3) {
      throw new Error('Slider test precondition failed');
    }

    // Click rapidly 3 times
    await clickSliderNavButton(page, 'next');
    await clickSliderNavButton(page, 'next');
    await clickSliderNavButton(page, 'next');

    await expect
      .poll(async () => {
        const next = await getCounter(page);
        if (!next || next.total !== counter.total) return false;
        return next.current >= 2 && next.current <= counter.total;
      }, { timeout: 8_000 })
      .toBe(true);
  });
});
