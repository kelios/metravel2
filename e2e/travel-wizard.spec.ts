import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { test, expect } from './fixtures';
import { devices, request } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { installNoConsoleErrorsGuard } from './helpers/consoleGuards';
import { acceptAuthTerms, ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth';
import { seedNecessaryConsent } from './helpers/storage';
import { dismissConsentBanner } from './helpers/consentBanner';
import { runtimeViewport } from './helpers/runtimeViewport';
import { mobileProfile } from './helpers/mobileProfile';
import { mockTravelWizardUpsert } from './helpers/travelWizardFixture';

const tinyPngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=',
  'base64',
);

const e2eEmail = process.env.E2E_EMAIL;
const e2ePassword = process.env.E2E_PASSWORD;

const USE_REAL_API = process.env.E2E_USE_REAL_API === '1';
const pixel7MobileWeb = mobileProfile({
  userAgent: devices['Pixel 7'].userAgent,
  viewport: runtimeViewport(devices['Pixel 7'].viewport),
  deviceScaleFactor: devices['Pixel 7'].deviceScaleFactor,
});

/** Сколько раз страница сходила за каждым словарём (см. тест про дубли ниже). */
type DictionaryRequestCounts = { filters: number; countries: number };

const maybeMockTravelFilters = async (
  page: Page,
  options?: {
    pointCategories?: Array<{ id: number; name: string }>;
    beforeFiltersResponse?: () => Promise<void>;
    forceMock?: boolean;
  },
): Promise<DictionaryRequestCounts> => {
  const counts: DictionaryRequestCounts = { filters: 0, countries: 0 };
  if (USE_REAL_API && !options?.forceMock) return counts;

  const payload = {
    categories: [{ id: 1, name: 'Город' }],
    transports: [{ id: 1, name: 'Авто' }],
    companions: [{ id: 1, name: 'Соло' }],
    complexity: [{ id: 1, name: 'Легко' }],
    month: [{ id: 1, name: 'Январь' }],
    over_nights_stay: [{ id: 1, name: 'Отель' }],
    categoryTravelAddress: options?.pointCategories ?? [
      { id: 1, name: 'Башня' },
      { id: 2, name: 'Ресторан' },
    ],
    sortings: [{ id: 'created-desc', name: 'Сначала новые', sortBy: 'created_at', sortOrder: 'desc' }],
  };
  const countriesPayload = [
    { country_id: 250, title_ru: 'Франция' },
    { country_id: 268, title_ru: 'Грузия' },
    { country_id: 643, title_ru: 'Россия' },
  ];

  const patterns = [
    '**/api/getFiltersTravel/**',
    '**/api/getFiltersTravel/',
    '**/getFiltersTravel/**',
    '**/getFiltersTravel/',
  ];

  for (const pattern of patterns) {
    await page.route(pattern, async (route) => {
      counts.filters += 1;
      const body = JSON.stringify(payload);
      await options?.beforeFiltersResponse?.();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body,
      });
    });
  }

  for (const pattern of ['**/api/countries/**', '**/api/countries/', '**/countries/**', '**/countries/']) {
    await page.route(pattern, async (route) => {
      counts.countries += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(countriesPayload),
      });
    });
  }

  return counts;
};

// #4449: подсказки мастера и заметки идут в свой шлюз адресного поиска
// (`POST /api/routing/address-search/`), а страну выбранной точки даёт один
// обратный геокод — справочник `/api/countries/` сопоставляется по имени.
const MOCK_PLACES = [
  { keys: ['тбилиси', 'tbilisi'], name: 'Тбилиси', country: 'Грузия', code: 'ge', lat: 41.7151377, lng: 44.827096 },
  { keys: ['казбеги', 'kazbegi'], name: 'Казбеги', country: 'Грузия', code: 'ge', lat: 42.658, lng: 44.643 },
  { keys: ['париж', 'paris', 'эйф', 'eiffel'], name: 'Париж', country: 'Франция', code: 'fr', lat: 48.8566, lng: 2.3522 },
  { keys: ['москва', 'moscow'], name: 'Москва', country: 'Россия', code: 'ru', lat: 55.7558, lng: 37.6173 },
];

const maybeMockAddressSearch = async (page: Page) => {
  await page.route('**/api/routing/address-search/**', async (route) => {
    const text = String((route.request().postDataJSON() as { text?: string } | null)?.text ?? '').toLowerCase();
    const results = MOCK_PLACES.filter((place) => place.keys.some((key) => text.includes(key))).map((place) => ({
      label: `${place.name}, ${place.country}`,
      name: place.name,
      street: null,
      locality: null,
      country_code: place.code.toUpperCase(),
      layer: 'city',
      category: 'place=city',
      lat: place.lat,
      lng: place.lng,
    }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results }) });
  });
  await page.route('https://nominatim.openstreetmap.org/reverse**', async (route) => {
    const url = new URL(route.request().url());
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lon'));
    const place = MOCK_PLACES.find((item) => Math.abs(item.lat - lat) < 0.01 && Math.abs(item.lng - lng) < 0.01);
    if (!place) return route.fallback();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: place.name,
        display_name: `${place.name}, ${place.country}`,
        address: { city: place.name, country: place.country, country_code: place.code },
      }),
    });
  });
};

const maybeMockTravelUpsert = async (page: Page, options?: { forceMock?: boolean }) => {
  if (USE_REAL_API && !options?.forceMock) return;

  await mockTravelWizardUpsert(page);
};

const maybeMockExifGps = async (page: Page) => {
  await page.addInitScript(() => {
    (window as typeof window & {
      __METRAVEL_E2E_EXIF_GPS__?: { lat: number; lng: number };
    }).__METRAVEL_E2E_EXIF_GPS__ = {
      lat: 49.6274333333,
      lng: 21.1955611111,
    };
  });
};

const maybeMockImageUpload = async (page: Page) => {
  if (USE_REAL_API) return;

  await page.route('**/api/upload**', async (route) => {
    if (route.request().method().toUpperCase() !== 'POST') {
      await route.fallback();
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        url: 'https://example.com/travel-address/e2e-point.webp',
      }),
    });
  });
};

const maybeDismissRouteCoachmark = async (page: Page) => {
  const okButton = page.getByText('Понятно', { exact: true });
  if (await okButton.isVisible().catch(() => false)) {
    await okButton.click({ force: true }).catch(() => null);
  }
};

const ensureCanCreateTravel = async (page: Page): Promise<void> => {
  await dismissConsentBanner(page);
  const authGate = page.getByText('Войдите, чтобы создать путешествие', { exact: true });
  const nameInput = page.getByPlaceholder('Например: Неделя в Грузии');
  if (await authGate.isVisible().catch(() => false)) {
    // Live-contract mode authenticates against the configured backend. The
    // deterministic regression mode is seeded in the file-level beforeEach.
    await maybeLogin(page);
    await page.goto('/travel/new');
    await dismissConsentBanner(page);
  }

  await expect(authGate).toBeHidden({ timeout: 15_000 });
  await expect(nameInput).toBeVisible({ timeout: 15_000 });
};

const dismissDraftRecoveryDialog = async (page: Page) => {
  // Autosave can write a draft mid-test; if the wizard remounts under load the
  // recovery dialog reappears and its overlay intercepts header clicks.
  const dialogButton = page.getByLabel('Открыть сохранённую версию').first();
  if (await dialogButton.isVisible().catch(() => false)) {
    await dialogButton.click().catch(() => null);
    await dialogButton.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => null);
  }
};

// Under heavy parallel load the wizard can remount and resurface the draft-recovery
// dialog whose full-screen overlay intercepts clicks. Auto-dismiss it whenever it
// appears so it never blocks an interaction (any click, milestone, menu, etc.).
const installDraftRecoveryAutoDismiss = async (page: Page) => {
  await page.addLocatorHandler(
    page.getByLabel('Открыть сохранённую версию'),
    async (locator) => {
      await locator.click({ timeout: 5_000 }).catch(() => null);
    },
    { noWaitAfter: true }
  );
};

const openWizardActionMenu = async (page: Page) => {
  // Label toggles between "Открыть"/"Закрыть меню действий", so match both.
  const trigger = page
    .getByTestId('travel-wizard-more')
    .or(page.getByRole('button', { name: /меню действий/i }))
    .first();
  await expect(trigger).toBeVisible({ timeout: 15_000 });
  await dismissDraftRecoveryDialog(page);
  await trigger.click({ timeout: 5_000 }).catch(() => null);
};

const clickWizardMenuAction = async (page: Page, testId: string, name: RegExp) => {
  const action = page.getByTestId(testId).or(page.getByRole('menuitem', { name })).first();
  // Signal-based retry: a transient draft-recovery overlay can swallow the open
  // click under load, so keep opening the menu until the action is visible.
  await expect(async () => {
    if (!(await action.isVisible().catch(() => false))) {
      await openWizardActionMenu(page);
    }
    await expect(action).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
  await action.click();
};

const maybeLogin = async (page: Page) => {
  if (!USE_REAL_API) return true;
  if (!e2eEmail || !e2ePassword) return false;

  await page.goto('/login');
  await dismissConsentBanner(page);

  const emailCandidates = [
    page.locator('input[type="email"]'),
    page.locator('input[name*="email" i]'),
    page.locator('input[autocomplete="email"]'),
    page.getByPlaceholder('Email'),
    page.getByLabel('Email'),
    page.getByRole('textbox', { name: /^email$/i }),
  ];

  const passwordCandidates = [
    page.locator('input[type="password"]'),
    page.locator('input[name*="pass" i]'),
    page.locator('input[autocomplete="current-password"]'),
    page.getByPlaceholder('Пароль'),
    page.getByPlaceholder('Password'),
    page.getByLabel(/пароль|password/i),
  ];

  const pickVisible = async (candidates: any[], timeoutMs: number) => {
    let found: ReturnType<typeof candidates[number]['first']> | null = null;
    await expect
      .poll(
        async () => {
          for (const c of candidates) {
            const loc = c.first();
            if (await loc.isVisible().catch(() => false)) {
              found = loc;
              return true;
            }
          }
          return false;
        },
        { timeout: timeoutMs },
      )
      .toBe(true)
      .catch(() => false);
    if (found) return found;
    await Promise.race(candidates.map((c) => c.first().waitFor({ state: 'visible', timeout: 1000 }).catch(() => null)));
    for (const c of candidates) {
      const loc = c.first();
      if (await loc.isVisible().catch(() => false)) return loc;
    }
    return null;
  };

  const emailBox = await pickVisible(emailCandidates, 30_000);
  if (!emailBox) return false;
  await emailBox.fill(e2eEmail);

  const passwordBox = await pickVisible(passwordCandidates, 30_000);
  if (!passwordBox) return false;
  await passwordBox.fill(e2ePassword);
  await acceptAuthTerms(page);

  await page.getByText('Войти', { exact: true }).click({ timeout: 30_000 }).catch(() => null);

  // Consider login successful if either:
  // - we navigated away from /login
  // - auth token appears in web storage (secure storage wrapper uses localStorage on web)
  try {
    await Promise.race([
      page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 60_000 }).catch(() => null),
      page
        .waitForFunction(() => {
          try {
            const v = window.localStorage?.getItem('secure_userToken');
            return typeof v === 'string' && v.length > 0;
          } catch {
            return false;
          }
        }, { timeout: 60_000 })
        .catch(() => null),
      page.getByText('Неверный email или пароль.', { exact: true }).waitFor({ state: 'visible', timeout: 60_000 }).catch(() => null),
    ]);
  } catch {
    return false;
  }

  if (await page.getByText('Неверный email или пароль.', { exact: true }).isVisible().catch(() => false)) {
    return false;
  }

  await page.waitForLoadState('networkidle').catch(() => null);
  return true;
};

const fillMinimumValidBasics = async (page: Page, name: string) => {
  await page.getByPlaceholder('Например: Неделя в Грузии').fill(name);
  await fillRichDescription(
    page,
    'Это описание для e2e теста. Оно достаточно длинное, чтобы пройти базовую валидацию (минимум 50 символов) и обеспечить стабильные переходы между шагами.'
  );
};

const waitForAutosaveOk = async (page: Page, timeoutMs: number = 30_000) => {
  const saved = page.locator('text=Сохранено').first();
  const autosaveError = page.locator('text=/Ошибка автосохранения/i').first();

  await Promise.race([
    saved.waitFor({ state: 'visible', timeout: timeoutMs }).catch(() => null),
    autosaveError.waitFor({ state: 'visible', timeout: timeoutMs }).catch(() => null),
  ]);

  if (await autosaveError.isVisible().catch(() => false)) {
    throw new Error('Autosave failed (Ошибка автосохранения)');
  }
};

const NEXT_BUTTON_NAMES = [
  /^(далее|далее:.*)$/i,
  /^к медиа/i,
  /^к деталям/i,
  /^к доп/i,
  /^к публикации/i,
];

const readWizardStep = async (page: Page): Promise<number | null> => {
  const select = page.getByTestId('travel-wizard-step-select').first();
  if ((await select.count()) === 0) return null;
  const label = await select.getAttribute('aria-label');
  const match = label?.match(/Шаг\s+(\d+)/i);
  return match ? Number(match[1]) : null;
};

const describeNextHit = (hit: { topTestId: string | null; topLabel: string | null }) =>
  hit.topTestId ?? hit.topLabel ?? 'another element';

const hitTestButton = async (button: Locator) => button.evaluate((el) => {
  const rect = el.getBoundingClientRect();
  const x = Math.round(rect.left + rect.width / 2);
  const y = Math.round(rect.top + rect.height / 2);
  const top = document.elementFromPoint(x, y);
  const marked = top?.closest('[data-testid]');
  const rawLabel = top?.getAttribute('aria-label') || top?.textContent || '';
  return {
    x,
    y,
    owns: top === el || (top != null && el.contains(top)),
    topTestId: marked?.getAttribute('data-testid') ?? null,
    topLabel: rawLabel.trim().replace(/\s+/g, ' ').slice(0, 120) || null,
  };
});

const clickNext = async (page: Page) => {
  let button: Locator | null = null;
  for (const name of NEXT_BUTTON_NAMES) {
    const candidate = page.getByRole('button', { name }).first();
    if (!(await candidate.isVisible().catch(() => false))) continue;
    if (await candidate.isDisabled().catch(() => false)) continue;
    button = candidate;
    break;
  }
  if (!button) {
    throw new Error('Wizard next button is missing or disabled');
  }

  await button.scrollIntoViewIfNeeded();
  const before = await readWizardStep(page);
  if (before == null) {
    throw new Error('Wizard step number was not readable before Next');
  }
  const hit = await hitTestButton(button);
  if (!hit.owns) {
    throw new Error(
      `Next click intercepted at (${hit.x}, ${hit.y}) by ${describeNextHit(hit)}; wizard stayed on step ${before}`,
    );
  }

  await button.click({ timeout: 15_000 });
  await expect.poll(async () => readWizardStep(page), { timeout: 15_000 }).toBeGreaterThan(before);
};

const ensureOnStep2 = async (page: Page) => {
  const draftDialogTitle = page.getByText('Найден черновик', { exact: true });
  if (await draftDialogTitle.isVisible().catch(() => false)) {
    const startOver = page.getByLabel('Начать заново').first();
    await startOver.click({ force: true }).catch(() => null);
    await draftDialogTitle.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => null);
  }

  const step2ErrorTitle = page.locator('text=/Ошибка на шаге 2/i').first();
  if (await step2ErrorTitle.isVisible().catch(() => false)) {
    const goBack = page.getByLabel('Вернуться к предыдущему шагу').first();
    if (await goBack.isVisible().catch(() => false)) {
      await goBack.click().catch(() => null);
    }
  }

  const step2Scroll = page.getByTestId('travel-wizard.step-route.scroll').first();
  const step2Search = page.locator('[placeholder*="Поиск места"]').first();

  await Promise.race([
    step2Scroll.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => null),
    step2Search.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => null),
  ]);

  if (!(await step2Scroll.isVisible().catch(() => false)) && !(await step2Search.isVisible().catch(() => false))) {
    const milestone2 = page.locator('[aria-label^="Перейти к шагу 2"]').first();
    if (await milestone2.isVisible().catch(() => false)) {
      await milestone2.click().catch(() => null);
    }
  }

  await expect
    .poll(
      async () => {
        const scrollVisible = await step2Scroll.isVisible().catch(() => false);
        if (scrollVisible) return true;
        return await step2Search.isVisible().catch(() => false);
      },
      { timeout: 30_000 }
    )
    .toBeTruthy();

  // Ensure Leaflet core CSS is present on the route step as well (not only on /map).
  const leafletContainer = page.locator('.leaflet-container').first();
  await expect(leafletContainer).toBeVisible({ timeout: 30_000 });

  await expect
    .poll(
      async () =>
        await page.evaluate(() => {
          const link = document.querySelector('link[data-metravel-leaflet-css]') as HTMLLinkElement | null;
          return link?.href ?? '';
        }),
      { timeout: 30_000 }
    )
    .toContain('leaflet');

  await expect
    .poll(
      async () =>
        await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.className = 'leaflet-pane';
          document.body.appendChild(probe);
          const z = window.getComputedStyle(probe).zIndex;
          probe.remove();
          return z;
        }),
      { timeout: 30_000 }
    )
    .toBe('400');
};

const ensureOnStep3 = async (page: Page) => {
  const step3HeaderTitle = page.getByText('Медиа путешествия', { exact: true }).first();
  const step3PrimaryAction = page.getByRole('button', { name: /к деталям/i }).first();
  const step3MainImage = page.getByText('Главное изображение', { exact: true }).first();
  const step3Gallery = page.getByText('Галерея путешествия', { exact: true }).first();
  const step3Video = page.getByText(/Видео о путешествии/i).first();

  const isStep3Visible = async () => {
    return await Promise.any([
      step3HeaderTitle.isVisible().catch(() => false),
      step3PrimaryAction.isVisible().catch(() => false),
      step3MainImage.isVisible().catch(() => false),
      step3Gallery.isVisible().catch(() => false),
      step3Video.isVisible().catch(() => false),
    ]).catch(() => false);
  };

  const waitForStep3 = async (timeout: number) => {
    await Promise.race([
      step3HeaderTitle.waitFor({ state: 'visible', timeout }).catch(() => null),
      step3PrimaryAction.waitFor({ state: 'visible', timeout }).catch(() => null),
      step3MainImage.waitFor({ state: 'visible', timeout }).catch(() => null),
      step3Gallery.waitFor({ state: 'visible', timeout }).catch(() => null),
      step3Video.waitFor({ state: 'visible', timeout }).catch(() => null),
    ]);
  };

  await waitForStep3(15_000).catch(async () => {
    const milestone3 = page.locator('[aria-label^="Перейти к шагу 3"]').first();
    if (await milestone3.isVisible().catch(() => false)) {
      await milestone3.click().catch(() => null);
    }
  });

  // Retry a couple of times: on RN-web some clicks can be ignored due to overlays/focus.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await isStep3Visible()) break;

    // 1) Preferred: click the primary header action.
    const toMediaPrimary = page.getByRole('button', { name: /к медиа/i }).first();
    if (await toMediaPrimary.isVisible().catch(() => false)) {
      await toMediaPrimary.scrollIntoViewIfNeeded().catch(() => null);
      await toMediaPrimary.click({ force: true }).catch(() => null);
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      if (await isStep3Visible()) break;
    }

    // 2) Milestone with aria-label (if present).
    const milestone3 = page.locator('[aria-label^="Перейти к шагу 3"]').first();
    if (await milestone3.isVisible().catch(() => false)) {
      await milestone3.click({ force: true }).catch(() => null);
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      if (await isStep3Visible()) break;
    }

    // 3) Last resort: some RN-web snapshots show milestone buttons only as text numbers.
    const milestoneText3 = page.getByRole('button', { name: /^3$/ }).first();
    if (await milestoneText3.isVisible().catch(() => false)) {
      await milestoneText3.scrollIntoViewIfNeeded().catch(() => null);
      await milestoneText3.click({ force: true }).catch(() => null);
      await page.waitForLoadState('domcontentloaded').catch(() => null);
    }
  }

  await expect
    .poll(
      async () => {
        if (await step3HeaderTitle.isVisible().catch(() => false)) return true;
        if (await step3PrimaryAction.isVisible().catch(() => false)) return true;
        if (await step3MainImage.isVisible().catch(() => false)) return true;
        if (await step3Gallery.isVisible().catch(() => false)) return true;
        return await step3Video.isVisible().catch(() => false);
      },
      { timeout: 30_000 }
    )
    .toBeTruthy();
};

const fillRichDescription = async (page: Page, text: string) => {
  const editor = page.locator('.ql-editor').first();
  const editorVisible = await editor.isVisible({ timeout: 15_000 }).catch(() => false);
  if (!editorVisible) {
    // Some responsive layouts use a plain editor instead of Quill.
    const fallback = page.locator('textarea, [contenteditable="true"]').first();
    await expect(fallback).toBeVisible({ timeout: 5_000 });
    await fallback.fill(text);
    return;
  }
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(text);
};

const isKnownLeafletPositionError = (message: string) =>
  /Cannot read properties of undefined \(reading ['"]_leaflet_pos['"]\)/i.test(message);

const verifyGalleryLoads = async (page: Page, viewport: 'desktop' | 'mobile') => {
  await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
  await ensureCanCreateTravel(page);
  await fillMinimumValidBasics(page, `E2E: gallery loads (${viewport})`);
  await clickNext(page);
  await ensureOnStep2(page);
  await maybeDismissRouteCoachmark(page);

  await page.getByRole('button', { name: 'Добавить точку вручную' }).click();
  await page.getByPlaceholder('49.609645, 18.845693').fill('41.7151377, 44.827096');
  await page.getByTestId('travel-wizard.step-route.manual.add').click();
  await expect(page.getByText(/Точек:\s*1/)).toBeVisible({ timeout: 15_000 });
  await maybeDismissRouteCoachmark(page);

  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(String(error?.message ?? error)));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });

  await clickNext(page);
  await ensureOnStep3(page);

  await expect(page.getByText('Загрузка галереи...', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Галерея', { exact: true }).first()).toBeVisible({ timeout: 15_000 });

  if (viewport === 'mobile') {
    await expect(page.getByTestId('gallery-mobile-pick')).toBeVisible({ timeout: 15_000 });
  } else {
    await expect(page.getByText('Перетащите сюда изображения', { exact: true })).toBeVisible({ timeout: 15_000 });
  }

  const unexpectedErrors = browserErrors.filter((message) => !isKnownLeafletPositionError(message));
  expect(unexpectedErrors, `Unexpected errors while opening gallery:\n${unexpectedErrors.join('\n---\n')}`).toEqual([]);
};

const verifyPointCategoryEditorStability = async (page: Page) => {
  const guard = installNoConsoleErrorsGuard(page);

  await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
  await ensureCanCreateTravel(page);

  await page.getByPlaceholder('Например: Неделя в Грузии').fill('E2E: point category select');
  await fillRichDescription(page, 'Описание для e2e: достаточно длинное, чтобы пройти шаг 1. '.repeat(3));
  await clickNext(page);
  await ensureOnStep2(page);
  await maybeDismissRouteCoachmark(page);

  await page.fill('[placeholder*="Поиск места"]', 'Эйф');
  // #4449: кириллица ищется явным поиском по Enter, подсказок на лету нет.
  await page.press('[placeholder*="Поиск места"]', 'Enter');
  const firstResult = page.locator('text=/Париж|Эйф|Франция/i').first();
  await firstResult.waitFor({ state: 'visible', timeout: 10_000 });
  await firstResult.click();
  await expect(page.getByText(/Точек:\s*1/)).toBeVisible({ timeout: 10_000 });

  const editButton = page.getByRole('button', { name: 'Редактировать', exact: true }).first();
  await editButton.waitFor({ state: 'visible', timeout: 10_000 });
  // Let React flush the passive effects caused by adding the point before the
  // editor-specific assertions begin.
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  guard.assertNoErrorsContaining('Maximum update depth exceeded');
  await editButton.click();
  guard.assertNoErrorsContaining('Maximum update depth exceeded');

  await page.getByText('Категории точки', { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
  guard.assertNoErrorsContaining('Maximum update depth exceeded');
  const categoriesTrigger = page.getByText('Выберите...', { exact: true }).first();
  await categoriesTrigger.click({ timeout: 10_000 });
  await expect(page.getByTestId('simple-multiselect.web-options-list')).toBeVisible();
  guard.assertNoErrorsContaining('Maximum update depth exceeded');

  const tower = page.getByText('Башня', { exact: true }).first();
  await tower.waitFor({ state: 'visible', timeout: 10_000 });
  await tower.click();
  guard.assertNoErrorsContaining('Maximum update depth exceeded');
  await page.getByText('Готово', { exact: true }).click({ timeout: 10_000 });

  await expect(page.getByText('Башня', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('simple-multiselect.web-selected-list')).toBeVisible();
  // The former FlashList failure was raised from layout effects after the
  // selection commit. Give those effects two paint frames before asserting.
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  guard.assertNoErrorsContaining('Maximum update depth exceeded');
  guard.assertNoErrorsContaining('Minified React error #185');
};

// Deterministic lifecycle/response race control. Live acceptance separately
// creates a category through the local admin and switches real browser tabs.
const verifyPointCategoryRefreshOnReturn = async (page: Page, viewport: 'desktop' | 'mobile') => {
  if (USE_REAL_API) {
    await ensureAuthedStorageFallback(page, { userId: '1', userName: 'E2E User' });
    await mockFakeAuthApis(page);
    await maybeMockTravelUpsert(page, { forceMock: true });
  }
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
  });
  const travelId = 151800;
  const photoUrl = 'https://example.com/e2e/category-refresh-point.png';
  const point = {
    id: 151801, lat: 48.8566, lng: 2.3522, country: 250,
    address: 'Париж, Франция', categories: [1], image: photoUrl,
  };
  const newCategory = { id: 151802, name: 'Планетарий E2E1518' };
  const pointCategories = [{ id: 1, name: 'Башня' }];
  let holdResponse = false;
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve; });
  const counts = await maybeMockTravelFilters(page, {
    forceMock: true,
    pointCategories,
    beforeFiltersResponse: () => holdResponse ? responseGate : Promise.resolve(),
  });
  await page.route(photoUrl, (route) => route.fulfill({
    status: 200, contentType: 'image/png', body: tinyPngBuffer,
  }));
  await page.route('**/proxy/tiles/osm/**', (route) => route.fulfill({
    status: 200, contentType: 'image/png', body: tinyPngBuffer,
  }));
  await page.route(new RegExp(`/(?:api/)?travels/${travelId}/(?:\\?.*)?$`), (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({
      id: travelId, slug: 'e2e-category-return', name: 'E2E category freshness',
      description: 'Сохранённый черновик для проверки обновления категорий в открытом редакторе точки.',
      userIds: '1', user: { id: 1, name: 'E2E User' },
      countries: [{ country_id: 250, title_ru: 'Франция' }],
      coordsMeTravel: [point], gallery: [], travelAddress: [],
      categories: [], transports: [], companions: [], complexity: [],
      month: [], over_nights_stay: [], publish: false, moderation: false,
    }),
  }));
  await page.route(new RegExp(`/(?:api/)?travels/${travelId}/routes/(?:\\?.*)?$`), (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]',
  }));

  // `travelId` is fictional (no such row exists in any backend). Only the
  // API above is mocked; the DOCUMENT for `/travel/${travelId}` is not —
  // deliberately left unmocked (#1954, item 3). On a target where
  // `/travel/<numeric-id>` is resolved server-side by DB lookup (#1932),
  // this fictional id would 404 independently of auth — a different
  // mechanism from the localStorage-fake-login family (#1954, items 1-2).
  //
  // An earlier version of this fix intercepted the document and served the
  // shell from `/` under this path. That was wrong: this suite's actual
  // default target, `scripts/serve-web-build.js`, does NOT fall back to a
  // generic shell for a dynamic route — it resolves `/travel/151800` to the
  // real, route-specific static export `dist/travel/[id].html` (see the
  // documented precedent at scripts/serve-web-build.js:47-54: a route
  // silently landing on `index.html` measures the home shell instead of its
  // own page). Substituting the home document there would have either
  // introduced a real hydration mismatch (`e2e/hydration-routes.spec.ts`
  // pins `Minified React error #418` as an observable failure mode) or
  // silently made this test assert against the wrong screen — exactly the
  // class of bug #1524 already fixed once for this route family. The
  // interception's only benefit — surviving a DB-backed 404 for a fictional
  // id — only applies on an nginx+Django target, and this suite does not
  // run there. Left unmocked on purpose; not solved for that hypothetical
  // target.
  await page.goto(`/travel/${travelId}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toHaveValue('E2E category freshness');
  const waitForFreshFilters = () => page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith('/getFiltersTravel/')
      && new URL(response.url()).searchParams.has('_fresh') && response.ok());
  await Promise.all([waitForFreshFilters(), clickNext(page)]);
  const stepRefreshedAt = Date.now();
  await ensureOnStep2(page);
  await maybeDismissRouteCoachmark(page);
  if (viewport === 'mobile') {
    await page.getByRole('button', { name: /^Показать точки \(1\)$/i }).click();
  }
  await page.getByRole('button', { name: 'Редактировать', exact: true }).first().click();
  const address = page.getByPlaceholder('Например: Парковка у озера Sucha');
  const editedAddress = 'Париж — несохранённая правка E2E1518';
  await address.fill(editedAddress);
  const pointPhoto = page.getByAltText('Предпросмотр', { exact: true });
  await expect(pointPhoto).toHaveAttribute('src', photoUrl);
  await expect.poll(() => pointPhoto.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  // Opening the picker also refreshes the dictionary (#1518). Consume its
  // pre-edit response before observing the separate refresh on tab return.
  const [pickerResponse] = await Promise.all([
    waitForFreshFilters(),
    page.getByTestId('simple-multiselect.selected-chip.1').click(),
  ]);
  expect((await pickerResponse.json()).categoryTravelAddress).toEqual(pointCategories);
  const search = page.getByPlaceholder('Поиск...', { exact: true });
  await search.fill('пла');
  await expect(page.getByTestId(`simple-multiselect.item.${newCategory.id}`)).toHaveCount(0);
  const countBeforeReturn = counts.filters;
  const countriesBeforeReturn = counts.countries;

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  pointCategories.push(newCategory);
  holdResponse = true;
  const freshResponse = waitForFreshFilters();
  try {
    expect(Date.now() - stepRefreshedAt).toBeLessThan(60_000);
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await expect.poll(() => counts.filters).toBe(countBeforeReturn + 1);
    await expect(search).toHaveValue('пла');
    await expect(search).toBeFocused();
    await expect(address).toHaveValue(editedAddress);
    await expect(pointPhoto).toHaveAttribute('src', photoUrl);
    await expect(page.getByTestId('simple-multiselect.selected-chip.1')).toBeAttached();
    releaseResponse();
    const response = await freshResponse;
    const receivedAt = Date.now();
    expect((await response.json()).categoryTravelAddress).toContainEqual(newCategory);
    await expect(page.getByTestId(`simple-multiselect.item.${newCategory.id}`)).toBeVisible({ timeout: 5_000 });
    expect(Date.now() - receivedAt).toBeLessThan(5_000);
    // A duplicate activation after the reply must not become another return.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await expect(search).toHaveValue('пла');
    await expect(search).toBeFocused();
    // #4237: the ordinary author can select a newly published category, but
    // cannot create a global one, even for a non-matching prefix.
    await expect(page.getByRole('button', { name: 'Добавить категорию «пла»', exact: true })).toHaveCount(0);
    const evidenceDir = resolve('.codex-temp/task-1518-apply');
    await mkdir(evidenceDir, { recursive: true });
    await page.screenshot({ path: resolve(evidenceDir, `regression-${viewport}-prefix.png`) });
    await search.fill(newCategory.name);
    await expect(page.getByTestId(`simple-multiselect.item.${newCategory.id}`)).toBeVisible();
    await expect(page.getByRole('button', { name: `Добавить категорию «${newCategory.name}»`, exact: true })).toHaveCount(0);
    await search.fill('Башня');
    // Check the existing id through the actual selection behavior: the first
    // toggle must remove it, then restore it before leaving the picker.
    await page.getByTestId('simple-multiselect.item.1').click();
    await expect(page.getByTestId('simple-multiselect.selected-chip.1')).toHaveCount(0);
    await page.getByTestId('simple-multiselect.item.1').click();
    await page.getByText('Готово', { exact: true }).click();
    await expect(address).toHaveValue(editedAddress);
    await expect(pointPhoto).toHaveAttribute('src', photoUrl);
    await expect(page.getByTestId('simple-multiselect.selected-chip.1')).toBeAttached();
    expect(counts.filters).toBe(countBeforeReturn + 1);
    expect(counts.countries).toBe(countriesBeforeReturn);
    expect(browserErrors).toEqual([]);
  } finally {
    releaseResponse();
  }
};

test.beforeEach(async ({ page }) => {
  if (USE_REAL_API) return;
  await ensureAuthedStorageFallback(page, { userId: '1', userName: 'E2E User' });
  await mockFakeAuthApis(page);
});

/**
 * E2E тесты для создания путешествия
 * Проверяют полный flow от создания до публикации
 */

test.describe('Создание путешествия - Полный flow', () => {
  let dictionaryRequests: DictionaryRequestCounts;

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        // Prevent draft recovery dialog from blocking interactions.
        window.localStorage.removeItem('metravel_travel_draft_new');
        Object.keys(window.localStorage)
          .filter((k) => k.startsWith('metravel_travel_draft_'))
          .forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // ignore
      }
    });
    await installDraftRecoveryAutoDismiss(page);
    await maybeMockTravelUpsert(page);
    dictionaryRequests = await maybeMockTravelFilters(page);
    await maybeMockAddressSearch(page);
    await maybeMockImageUpload(page);
    await maybeMockExifGps(page);
    await maybeLogin(page);
    await page.goto('/');
  });

  // Словари визарда просили сразу два пути — стартовый idle-префетч через React
  // Query и useTravelFilters напрямую, — и каждый уходил в сеть своим запросом.
  // Теперь оба читают общий кэш api/miscOptimized.
  test('запрашивает каждый словарь не больше одного раза за загрузку', async ({ page }) => {
    // Счётчики читают перехваченные моки, поэтому словари всегда мокаем —
    // в том числе при E2E_USE_REAL_API=1, чтобы тест не skip'ался.
    await ensureAuthedStorageFallback(page, { userId: '1', userName: 'E2E User' });
    await mockFakeAuthApis(page);
    dictionaryRequests = await maybeMockTravelFilters(page, { forceMock: true });

    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();

    expect(dictionaryRequests.filters).toBeLessThanOrEqual(1);
    expect(dictionaryRequests.countries).toBeLessThanOrEqual(1);
  });

  test('@smoke галерея загружается на desktop web без вечного fallback', async ({ page }) => {
    await verifyGalleryLoads(page, 'desktop');
  });

  test('перехваченное «Далее» не считается переходом шага', async ({ page }) => {
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);
    await fillMinimumValidBasics(page, 'E2E: blocked next');
    await page.evaluate(() => {
      const cover = document.createElement('div');
      cover.dataset.testid = 'e2e-next-cover';
      cover.setAttribute('aria-label', 'e2e next cover');
      cover.style.position = 'fixed';
      cover.style.inset = '0';
      cover.style.zIndex = '2000';
      document.body.appendChild(cover);
    });

    await expect(clickNext(page)).rejects.toThrow(/intercepted at .* by e2e-next-cover/);
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toHaveValue('E2E: blocked next');
    await expect(page.getByTestId('travel-wizard.step-route.scroll')).toHaveCount(0);
  });

  test.describe('галерея на mobile web', () => {
    test.use(pixel7MobileWeb);

    test('@smoke галерея загружается на mobile web без вечного fallback', async ({ page }) => {
      await verifyGalleryLoads(page, 'mobile');
    });
  });

  test('должен создать полное путешествие через все шаги', async ({ page }) => {
    // Шаг 0: Переход к созданию
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);
    await expect(page).toHaveURL(/\/travel\/new/);

    // Шаг 1: Основная информация
    await test.step('Шаг 1: Заполнение названия и описания', async () => {
      await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();

      // Заполняем название
      await page.getByPlaceholder('Например: Неделя в Грузии').fill('Тестовое путешествие по Грузии');

      // Заполняем описание
      await fillRichDescription(page, 'Это тестовое описание путешествия по красивой Грузии. ' +
        'Мы посетим Тбилиси, горы и попробуем вино.');

      // Проверяем автосохранение
      await waitForAutosaveOk(page, 30_000).catch(() => null);

      // Переход к следующему шагу
      await clickNext(page);

      // Ensure we actually moved to Step 2; if not, use milestone navigation.
      await ensureOnStep2(page);
    });

    // Шаг 2: Маршрут
    await test.step('Шаг 2: Добавление точек маршрута', async () => {
      await ensureOnStep2(page);
      await maybeDismissRouteCoachmark(page);

      // Проверяем наличие поля поиска
      await expect(page.locator('[placeholder*="Поиск места"]')).toBeVisible();

      // Search-based selection can be flaky on RN-web (clicks may be swallowed by overlays).
      // Use the manual point flow instead (selectors based on visible labels/placeholders).
      await page.getByRole('button', { name: 'Добавить точку вручную' }).click();
      const coords = page.getByPlaceholder('49.609645, 18.845693');
      await expect(coords).toBeVisible({ timeout: 10_000 });
      await coords.fill('41.7151377, 44.827096');
      await page.getByTestId('travel-wizard.step-route.manual.add').click();
      await expect(page.locator('text=Точек: 1')).toBeVisible({ timeout: 15_000 });

      // Coachmark can re-appear after interactions; ensure it's dismissed before clicking next.
      await maybeDismissRouteCoachmark(page);

      // Переход к следующему шагу
      await clickNext(page);

      // Ensure we actually moved to Step 3; if not, use milestone navigation.
      await ensureOnStep3(page);
    });

    // Шаг 3: Медиа
    await test.step('Шаг 3: Медиа (пропускаем загрузку)', async () => {
      // Some builds can keep us on step 2 if "Next" didn't fire; use stable step-3 markers
      // and fall back to milestone navigation.
      const step3MainImage = page.getByText('Главное изображение', { exact: true }).first();
      const step3Gallery = page.getByText('Галерея путешествия', { exact: true }).first();
      const step3Video = page.getByText(/Видео о путешествии/i).first();

      const waitForStep3 = async (timeout: number) => {
        await Promise.race([
          step3MainImage.waitFor({ state: 'visible', timeout }).catch(() => null),
          step3Gallery.waitFor({ state: 'visible', timeout }).catch(() => null),
          step3Video.waitFor({ state: 'visible', timeout }).catch(() => null),
        ]);
      };

      await waitForStep3(15_000).catch(async () => {
        const milestone3 = page.locator('[aria-label^="Перейти к шагу 3"]').first();
        if (await milestone3.isVisible().catch(() => false)) {
          await milestone3.click().catch(() => null);
        }
      });

      const isOnStep3 = await Promise.any([
        step3MainImage.isVisible().catch(() => false),
        step3Gallery.isVisible().catch(() => false),
        step3Video.isVisible().catch(() => false),
      ]).catch(() => false);
      if (!isOnStep3) {
        const milestone3 = page.locator('[aria-label^="Перейти к шагу 3"]').first();
        if (await milestone3.isVisible().catch(() => false)) {
          await milestone3.click().catch(() => null);
        }
        await waitForStep3(15_000);
      }

      // Пропускаем загрузку и идем дальше
      await clickNext(page);
    });

    // Шаг 4: Детали
    await test.step('Шаг 4: Детали путешествия', async () => {
      const step4Title = page.locator('text=/Детали маршрута/i').first();
      const step4Recommendations = page.locator('text=Рекомендационные поля').first();
      const step4Plus = page.locator('text=Плюсы').first();

      const waitForStep4 = async (timeout: number) => {
        await Promise.race([
          step4Title.waitFor({ state: 'visible', timeout }).catch(() => null),
          step4Recommendations.waitFor({ state: 'visible', timeout }).catch(() => null),
          step4Plus.waitFor({ state: 'visible', timeout }).catch(() => null),
        ]);
      };

      await waitForStep4(15_000).catch(async () => {
        const milestone4 = page.locator('[aria-label^="Перейти к шагу 4"]').first();
        if (await milestone4.isVisible().catch(() => false)) {
          await milestone4.click().catch(() => null);
        }
      });

      const isOnStep4 = await expect
        .poll(
          async () => {
            if (await step4Title.isVisible().catch(() => false)) return true;
            if (await step4Recommendations.isVisible().catch(() => false)) return true;
            return await step4Plus.isVisible().catch(() => false);
          },
          { timeout: 30_000 }
        )
        .toBeTruthy()
        .then(() => true)
        .catch(() => false);

      if (!isOnStep4) {
        const milestone4 = page.locator('[aria-label^="Перейти к шагу 4"]').first();
        if (await milestone4.isVisible().catch(() => false)) {
          await milestone4.click().catch(() => null);
        }
        await waitForStep4(15_000);
      }

      await expect
        .poll(
          async () => {
            if (await step4Title.isVisible().catch(() => false)) return true;
            if (await step4Recommendations.isVisible().catch(() => false)) return true;
            return await step4Plus.isVisible().catch(() => false);
          },
          { timeout: 30_000 }
        )
        .toBeTruthy();

      // Можем добавить детали здесь если нужно

      // Переход дальше
      await clickNext(page);
    });

    // Шаг 5: Дополнительные параметры
    await test.step('Шаг 5: Дополнительные параметры', async () => {
      await expect(page.locator('text=Дополнительные параметры').first()).toBeVisible();

      // Проверяем группировку
      await expect(page.locator('text=Дополнительные параметры').first()).toBeVisible();
      const additionalSectionToggle = page.getByRole('button', {
        name: /^(?:Свернуть|Развернуть): Дополнительные параметры$/,
      });
      await expect(additionalSectionToggle).toBeVisible();
      await expect(page.getByText(/^\d+\/10$/)).toBeVisible();

      // Выбираем категории (если группа открыта)
      const categoriesLabel = page.locator('text=Категории путешествий');
      if (await categoriesLabel.isVisible()) {
        // Можем выбрать категории здесь
      }

      const visitedDatesSent: string[] = [];
      const recordVisitedDate = (request: import('@playwright/test').Request) => {
        if (!request.url().includes('/travels/upsert/') || request.method() !== 'PUT') return;
        try {
          const payload = request.postDataJSON() as { visitedDate?: unknown };
          if (typeof payload.visitedDate === 'string') visitedDatesSent.push(payload.visitedDate);
        } catch {
          // Ignore unrelated requests without a JSON body.
        }
      };
      page.on('request', recordVisitedDate);

      const exactDateInput = page.getByTestId('travel-visited-date-input');
      await expect(exactDateInput).toBeVisible();
      await exactDateInput.fill('26.07.2026');
      await expect(exactDateInput).toHaveValue('26.07.2026');

      // The user can select just the year and replace it without opening the calendar.
      await exactDateInput.evaluate((element) => {
        const input = element as HTMLInputElement;
        input.focus();
        input.setSelectionRange(6, 10);
      });
      await page.keyboard.type('2025');
      await expect(exactDateInput).toHaveValue('26.07.2025');
      await expect(page.getByTestId('travel-visited-date-picker')).toHaveValue('2025-07-26');

      await expect
        .poll(() => visitedDatesSent.at(-1), { timeout: 15_000 })
        .toBe('2025-07-26');

      const picker = page.getByTestId('travel-visited-date-picker');
      await picker.evaluate((element) => {
        Object.defineProperty(element, 'showPicker', {
          configurable: true,
          value: () => element.setAttribute('data-picker-opened', 'true'),
        });
      });
      await page.getByTestId('travel-visited-date-calendar-button').click();
      await expect(picker).toHaveAttribute('data-picker-opened', 'true');
      page.off('request', recordVisitedDate);

      // Переход дальше
      await clickNext(page);
    });

    // Шаг 6: Публикация
    await test.step('Шаг 6: Публикация', async () => {
      await expect(page.locator('text=/Публикация/')).toBeVisible();

      // Проверяем разделенный чеклист
      await expect(page.locator('text=Обязательно для публикации')).toBeVisible();
      await expect(page.locator('text=Рекомендуем заполнить')).toBeVisible();

      // Проверяем что обязательные пункты выполнены
      await expect(page.locator('text=Название маршрута')).toBeVisible();
      await expect(page.locator('text=Описание маршрута')).toBeVisible();
      await expect(page.locator('text=Маршрут на карте')).toBeVisible();
      await expect(page.locator('text=Страны маршрута')).toBeVisible();
      await expect(page.locator('text=Категории маршрута')).toBeVisible();
      await expect(page.locator('text=Фото или обложка')).toBeVisible();

      // Обычное сохранение сохраняет текущий статус черновика.
      await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();

      const savedResponse = page.waitForResponse((response) =>
        ['POST', 'PUT'].includes(response.request().method())
          && /\/travels\/upsert\/?$/.test(new URL(response.url()).pathname),
      { timeout: 30_000 });
      await page.getByTestId('primary-button').filter({ visible: true }).first().click();
      const response = await savedResponse;
      expect(response.ok(), `Draft save returned HTTP ${response.status()}`).toBe(true);
      const body = response.request().postDataJSON() as Record<string, unknown> & { data?: Record<string, unknown> };
      expect((body.data ?? body).publication_status).toBe('draft');
      await expect(page).toHaveURL(/\/metravel(?:[?#]|$)/);
    });
  });

  // #2666: короткая заметка — два экрана от входа до отправки; полный мастер не меняется.
  test('заметка о поездке: фото → место и рассказ → модерация', async ({ page }) => {
    const upserts: Array<Record<string, unknown>> = [];
    page.on('request', (request) => {
      if (!/\/travels\/upsert\/?/.test(request.url()) || request.method() !== 'PUT') return;
      try {
        const body = JSON.parse(request.postData() ?? '{}');
        upserts.push(body?.data ?? body);
      } catch {
        // ignore
      }
    });

    // #2829: переиспользованный экран должен сменить режим после настоящего
    // перехода через меню; прямой page.goto(mode=note) скрывает этот регресс.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);
    const fullWizardDocument = await page.evaluate(() => performance.timeOrigin);
    await page.locator('[data-testid="account-menu-anchor"]:visible')
      .or(page.getByRole('button', { name: /Открыть меню аккаунта/i })).first().click();
    const menu = page.getByTestId('web-menu-panel');
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Путешествия', exact: true }).click();
    await menu.getByRole('link', { name: 'Короткая заметка', exact: true }).click();
    await expect(page).toHaveURL(/\/travel\/new\?mode=note(?:&|$)/);
    await expect(page.getByTestId('travel-note.root')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toHaveCount(0);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(fullWizardDocument);
    await expect(page.getByText('Фото с поездки', { exact: true })).toBeVisible();

    // Черновик создаётся по первому выбранному фото, не при открытии страницы.
    expect(upserts).toHaveLength(0);
    // The lazy dropzone fallback also contains an input, but has no change handler.
    // Its replacement exposes accept/multiple once file selection is ready.
    await page.getByTestId('travel-note.root').locator('input[type="file"][multiple][accept]').setInputFiles({
      name: 'note-photo.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer,
    });
    await expect.poll(() => upserts.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(upserts[0]).toEqual(expect.objectContaining({ publication_format: 'note' }));

    await page.getByTestId('travel-note.next').click();
    const placeSearch = page.getByPlaceholder('Например, Мирский замок');
    await placeSearch.fill('Париж');
    // #4449: Cyrillic has no as-you-type suggestions; Enter runs the explicit search.
    await placeSearch.press('Enter');
    await page.getByTestId('location-result-0').click();
    await expect(page.getByText('Страна: Франция', { exact: true })).toBeVisible();
    await expect(page.getByTestId('travel-note.name')).toHaveValue(/Париж/);

    await page.getByTestId('travel-note.story').fill(
      'Заехали сюда по дороге домой и остались до заката у старой мельницы на окраине.',
    );
    await expect(page.getByTestId('travel-note.story-counter')).toHaveText('Текста достаточно для отправки');

    await page.getByTestId('travel-note.submit').click();
    await expect(page.getByTestId('travel-note.submitted')).toBeVisible({ timeout: 15_000 });
    const submit = upserts.at(-1);
    expect(submit).toEqual(expect.objectContaining({
      publication_format: 'note',
      publication_status: 'pending_review',
      enforce_moderation_validation: true,
      categories: [],
    }));
    expect(submit).not.toHaveProperty('publish');
    expect(submit).not.toHaveProperty('moderation');
    expect((submit?.coordsMeTravel as Array<Record<string, unknown>>)?.[0]).toEqual(
      expect.objectContaining({ country: 250, categories: [] }),
    );

    // Без mode — прежний шестишаговый мастер.
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();
    await expect(page.getByTestId('travel-note.root')).toHaveCount(0);
  });

  test('заметка: без фото и места отправка не уходит, автор видит, чего не хватает', async ({ page }) => {
    await page.goto('/travel/new?mode=note', { waitUntil: 'domcontentloaded' });
    await dismissConsentBanner(page);
    await page.getByTestId('travel-note.next').click();
    await page.getByTestId('travel-note.submit').click();
    await expect(page.getByTestId('travel-note.issues')).toBeVisible();
    await expect(page.getByText('Добавьте фото: от 1 до 10', { exact: true })).toBeVisible();
    await expect(page.getByText('Выберите одно место', { exact: true })).toBeVisible();
  });

  test('должен создать быстрый черновик (Quick Mode)', async ({ page }) => {
    await maybeMockAddressSearch(page)
    const mockDraftId = 999_101
    const fulfillDraftSave = async (route: any) => {
      const method = route.request().method()
      if (!['POST', 'PUT', 'PATCH'].includes(method)) {
        return route.continue()
      }

      return route.fulfill({
        status: method === 'POST' ? 201 : 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: mockDraftId,
          slug: String(mockDraftId),
          url: `/travels/${mockDraftId}`,
        }),
      })
    }

    await page.route('**/api/travels/', fulfillDraftSave)
    await page.route('**/api/travels/**', fulfillDraftSave)

    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Шаг 1: Только название
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();

    // Заполняем только название
    await page.getByPlaceholder('Например: Неделя в Грузии').fill('Быстрый черновик');

    // Кликаем по Quick Draft (или fallback на "Сохранить" в текущем UI)
    const quickDraftButton = page.getByRole('button', { name: /быстрый черновик/i }).first();
    if (await quickDraftButton.isVisible().catch(() => false)) {
      await quickDraftButton.click();
    } else if (await page.getByTestId('travel-wizard-more').isVisible().catch(() => false)) {
      await clickWizardMenuAction(page, 'travel-wizard-quick-draft', /быстрый черновик/i);
    } else {
      await page.getByRole('button', { name: /сохранить/i }).first().click();
    }

    // Успех может проявиться по-разному: toast и/или редирект.
    const quickDraftSuccess = await Promise.any([
      page.locator('text=Черновик сохранен').first().waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'toast'),
      page.locator('text=Сохранено').first().waitFor({ state: 'visible', timeout: 20_000 }).then(() => 'saved'),
      page.waitForURL(/\/metravel/, { timeout: 20_000 }).then(() => 'redirect'),
    ]).catch(() => null);
    expect(quickDraftSuccess).toBeTruthy();
  });

  test('должен показать ошибку при Quick Draft без названия', async ({ page }) => {
    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Не заполняем название
    const quickDraftButton = page.getByRole('button', { name: /быстрый черновик/i }).first();
    if (await quickDraftButton.isVisible().catch(() => false)) {
      await quickDraftButton.click();
    } else if (await page.getByTestId('travel-wizard-more').isVisible().catch(() => false)) {
      await clickWizardMenuAction(page, 'travel-wizard-quick-draft', /быстрый черновик/i);
    } else {
      await page.getByRole('button', { name: /сохранить/i }).first().click();
    }

    // Проверяем валидацию: либо явная ошибка, либо сохранение блокируется и
    // форма остается на шаге 1 с пустым названием.
    const hasValidationMessage = await page
      .locator('text=/Заполните название|название.*обяз|Название маршрута/i')
      .first()
      .isVisible({ timeout: 5_000 })
      .catch(() => false);

    if (hasValidationMessage) return;

    await expect(page).toHaveURL(/\/travel\/new/, { timeout: 10_000 });
    const titleInput = page.getByPlaceholder('Например: Неделя в Грузии');
    await expect(titleInput).toBeVisible();
    await expect(titleInput).toHaveValue('');

    if (await page.getByTestId('travel-wizard-more').isVisible().catch(() => false)) {
      await openWizardActionMenu(page);
    }
    const quickDraftStillVisible = await page
      .getByRole('menuitem', { name: /быстрый черновик/i })
      .or(page.getByRole('button', { name: /быстрый черновик/i }))
      .or(page.getByTestId('travel-wizard-quick-draft'))
      .first()
      .isVisible()
      .catch(() => false);
    expect(quickDraftStillVisible).toBe(true);
  });

  test('должен показать превью карточки', async ({ page }) => {
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);

    await fillMinimumValidBasics(page, 'Тестовое путешествие');
    await waitForAutosaveOk(page).catch(() => null);

    // Кликаем по кнопке превью в header
    await clickWizardMenuAction(page, 'travel-wizard-preview', /показать превью|превью/i);

    // Проверяем что модальное окно открылось
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Превью карточки', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Тестовое путешествие', { exact: true })).toBeVisible();
    const dialogText = (await dialog.textContent()) || '';
    expect(dialogText.length).toBeGreaterThan(40);

    // Закрываем модальное окно
    const closeButton = page.getByLabel('Закрыть превью').first();
    if (await closeButton.isVisible().catch(() => false)) {
      await closeButton.click().catch(() => null);
    }
    if (await dialog.isVisible().catch(() => false)) {
      // Fallback: click the overlay outside the modal content.
      await page.mouse.click(5, 5).catch(() => null);
    }
    if (await dialog.isVisible().catch(() => false)) {
      await page.keyboard.press('Escape').catch(() => null);
    }

    // Проверяем что модальное окно закрылось
    await expect(dialog).toBeHidden({ timeout: 10_000 });
  });

  test('должен использовать милестоны для навигации (desktop)', async ({ page, viewport: _viewport }) => {
    // Устанавливаем desktop размер
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Заполняем название чтобы можно было перейти дальше
    await fillMinimumValidBasics(page, 'Тест милестонов');
    await clickNext(page);

    // Ждем шаг 2
    await ensureOnStep2(page);

    // Проверяем наличие милестонов
    await expect(page.locator('[aria-label^="Перейти к шагу 1"]')).toBeVisible();
    await expect(page.locator('[aria-label^="Перейти к шагу 2"]')).toBeVisible();

    // Кликаем по шагу 1 через милестон
    await page.click('[aria-label^="Перейти к шагу 1"]');

    // Проверяем что вернулись на шаг 1
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();
  });

  test('должен автосохранять изменения', async ({ page }) => {
    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Default e2e mode uses mocked API so the suite can run without a backend.
    // Proxying to a real backend is allowed only when explicitly enabled.
    if (!USE_REAL_API) {
      await maybeMockTravelUpsert(page);
    }

    // Real mode uses the browser's cookie session through the configured web
    // proxy. A Node fetch + route.fulfill would hide real records from cleanup.

    // Заполняем название
    const upsertReqPromise = page
      .waitForRequest(
        (r) => r.method() === 'PUT' && r.url().includes('/travels/upsert/'),
        { timeout: 20_000 }
      );

    // Arm response waiter BEFORE any autosave could fire.
    const autoUpsertRespPromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' && response.url().includes('/travels/upsert/'),
      { timeout: 20_000 },
    );

    await page.getByPlaceholder('Например: Неделя в Грузии').fill('Тест автосохранения');

    // Триггерим blur, чтобы гарантированно запустить валидацию/автосейв.
    // waitForRequest/waitForResponse already armed above cover the 5s debounce.
    await page.keyboard.press('Tab').catch(() => null);

    const [upsertReq, upsertResp] = await Promise.all([upsertReqPromise, autoUpsertRespPromise]);
    expect(upsertReq.postDataJSON()).toEqual(
      expect.objectContaining({ name: 'Тест автосохранения' }),
    );

    const status = upsertResp.status();
    const bodyText = await upsertResp.text().catch(() => '');
    expect(
      status >= 200 && status < 300,
      `Expected autosave upsert response 2xx, got ${status}. Body: ${bodyText}`
    ).toBeTruthy();

    let saved: any = null;
    try {
      saved = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      saved = null;
    }

    const savedId = saved && typeof saved.id !== 'undefined' ? saved.id : null;
    expect(savedId, `Expected autosave upsert response to include id. Body: ${bodyText}`).toBeTruthy();

    // The deterministic contract ends at the browser/API boundary. Live mode
    // additionally verifies persistence by reading the saved record back.
    if (!USE_REAL_API) return;

    // Проверяем сохранение напрямую через API (стабильнее, чем UI роут /travel/:id,
    // который может упереться в CORS/фоновую загрузку/права).
    const apiBaseForRead = (process.env.E2E_API_URL || process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
    expect(apiBaseForRead).toBeTruthy();

    const token = await page
      .evaluate(() => {
        try {
          const encrypted = window.localStorage?.getItem('secure_userToken');
          if (!encrypted) return null;
          const key = 'metravel_encryption_key_v1';
          const raw = atob(encrypted);
          let result = '';
          for (let i = 0; i < raw.length; i++) {
            result += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
          }
          return result;
        } catch {
          return null;
        }
      })
      .catch(() => null);
    expect(token).toBeTruthy();

    const api = await request.newContext({
      baseURL: apiBaseForRead,
      extraHTTPHeaders: {
        Authorization: `Token ${token}`,
      },
    });
    const readResp = await api.get(`/api/travels/${savedId}/`);
    expect(readResp.ok()).toBeTruthy();
    const readJson: any = await readResp.json().catch(() => null);
    expect(readJson?.name).toBe('Тест автосохранения');
    await api.dispose();
  });

  const verifyPointPhotoUpload = async (page: Page, viewport: 'desktop' | 'mobile') => {
    let seenUpload = false;
    let capturedUpsertPayload: any = null;
    let uploadedPointId: string | null = null;
    let servedUploadedImageRequests = 0;
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedRequests: string[] = [];
    const httpErrors: string[] = [];
    let releaseUploadResponse!: () => void;
    const uploadResponseGate = new Promise<void>((resolve) => {
      releaseUploadResponse = resolve;
    });
    const fallbackPointImage = 'https://example.com/travel-cover/fallback.webp';
    const uploadedServerImage = 'https://example.com/e2e/travel-address-point.png';
    const evidenceDir = resolve('.codex-temp/task-1599');

    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('requestfailed', (request) => {
      failedRequests.push(
        `${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown error'}`,
      );
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        httpErrors.push(
          `${response.request().method()} ${response.url()} — ${response.status()}`,
        );
      }
    });

    await mkdir(evidenceDir, { recursive: true });
    await page.route('**/proxy/tiles/osm/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: tinyPngBuffer,
      });
    });
    await page.route(/\/(?:api\/)?travels\/\d+\/routes\/(?:\?.*)?$/, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
    });

    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);

    const expectDecodedImage = async (
      image: import('@playwright/test').Locator,
      expectedSourceKind: 'temporary' | 'server',
      expectedCurrentSrc?: string,
    ) => {
      await expect(image).toBeAttached({ timeout: 15_000 });
      await expect
        .poll(
          () =>
            image.evaluate(async (node) => {
              const element = node as HTMLImageElement;
              const currentSrc = element.currentSrc || element.src;
              let temporarySourceState = 'not-applicable';
              let temporarySourceSize = 'not-applicable';
              let temporarySourceType = 'not-applicable';
              let temporarySourceSignature = 'not-applicable';
              if (/^(?:blob:|data:)/i.test(currentSrc)) {
                try {
                  const response = await fetch(currentSrc);
                  const blob = await response.blob();
                  const bytes = new Uint8Array(await blob.arrayBuffer());
                  temporarySourceState = response.ok ? 'available' : 'unavailable';
                  temporarySourceSize = bytes.byteLength > 0 ? 'nonempty' : 'empty';
                  temporarySourceType = blob.type;
                  temporarySourceSignature = Array.from(bytes.slice(0, 8)).join(',');
                } catch {
                  temporarySourceState = 'unavailable';
                  temporarySourceSize = 'empty';
                }
              }
              return {
                completion: element.complete ? 'complete' : 'loading',
                widthState: element.naturalWidth > 0 ? 'decoded' : 'empty',
                heightState: element.naturalHeight > 0 ? 'decoded' : 'empty',
                opacity: Number.parseFloat(window.getComputedStyle(element).opacity),
                currentSrc,
                sourceKind: /^(?:blob:|data:)/i.test(currentSrc)
                  ? 'temporary'
                  : /(?:fallback|og-default)/i.test(currentSrc)
                    ? 'fallback'
                    : 'server',
                temporarySourceState,
                temporarySourceSize,
                temporarySourceType,
                temporarySourceSignature,
              };
            }),
          { timeout: 15_000 }
        )
        .toMatchObject({
          completion: 'complete',
          widthState: 'decoded',
          heightState: 'decoded',
          opacity: 1,
          sourceKind: expectedSourceKind,
          ...(expectedSourceKind === 'temporary'
            ? {
                temporarySourceState: 'available',
                temporarySourceSize: 'nonempty',
                temporarySourceType: 'image/png',
                temporarySourceSignature: '137,80,78,71,13,10,26,10',
              }
            : {}),
        });
      if (expectedCurrentSrc) {
        await expect
          .poll(
            () => image.evaluate((node) => {
              const element = node as HTMLImageElement;
              return element.currentSrc || element.src;
            }),
            { timeout: 15_000 },
          )
          .toBe(expectedCurrentSrc);
      }
    };

    await page.unroute('**/api/travels/upsert/**').catch(() => null);
    await page.unroute('**/api/travels/upsert/').catch(() => null);
    await page.unroute('**/travels/upsert/**').catch(() => null);
    await page.unroute('**/travels/upsert/').catch(() => null);
    await maybeMockTravelUpsert(page);

    const upsertPatterns = ['**/api/travels/upsert/**', '**/api/travels/upsert/', '**/travels/upsert/**', '**/travels/upsert/'];
    for (const pattern of upsertPatterns) {
      await page.route(pattern, async (route) => {
        const request = route.request();
        const method = request.method().toUpperCase();
        if (method !== 'PUT' && method !== 'POST') {
          await route.fallback();
          return;
        }

        let body: any = null;
        try {
          const raw = request.postData();
          body = raw ? JSON.parse(raw) : null;
        } catch {
          body = null;
        }

        const payload = body?.data ?? body ?? {};
        if (Array.isArray(payload?.coordsMeTravel) && payload.coordsMeTravel.length > 0) {
          capturedUpsertPayload = payload;
        }

        const firstMarkerImage = payload?.coordsMeTravel?.[0]?.image;
        const hasBlobImage = typeof firstMarkerImage === 'string' && /^blob:/i.test(firstMarkerImage);

        // #1182: `image` у точки опционален — бэк (`_normalize_coordinate_image`)
        // на отсутствующем ключе просто не трогает поле, на пустом пишет ''.
        // Раньше мок требовал непустую строку, и это закрепляло подстановку
        // чужой картинки (обложка/og-default), которая на проде оседала в БД
        // как ключ хранилища и давала вечный 404.
        await route.fulfill({
          status: hasBlobImage ? 400 : 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ...payload,
            id: payload?.id ?? 10001,
            coordsMeTravel: Array.isArray(payload?.coordsMeTravel)
              ? payload.coordsMeTravel.map((marker: any, index: number) => ({
                  ...marker,
                  id: marker?.id ?? 5000 + index,
                  image: fallbackPointImage,
                }))
              : [],
            detail: hasBlobImage ? 'blob image is not allowed' : undefined,
          }),
        });
      });
    }

    await page.route('**/api/upload**', async (route) => {
      if (route.request().method().toUpperCase() !== 'POST') {
        await route.fallback();
        return;
      }
      seenUpload = true;
      const rawUploadBody = route.request().postDataBuffer()?.toString('utf8') ?? '';
      uploadedPointId =
        rawUploadBody.match(/name="id"\r?\n\r?\n([^\r\n-]+)/)?.[1]?.trim() ||
        String(capturedUpsertPayload?.coordsMeTravel?.[0]?.id ?? '');
      await uploadResponseGate;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ url: uploadedServerImage }),
      });
    });
    await page.route(uploadedServerImage, async (route) => {
      servedUploadedImageRequests += 1;
      if (servedUploadedImageRequests === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'text/plain',
          body: 'transient image failure',
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: tinyPngBuffer,
      });
    });

    await fillMinimumValidBasics(page, 'Фото-точка e2e');
    await waitForAutosaveOk(page, 30_000).catch(() => null);
    await dismissConsentBanner(page);
    await clickNext(page);
    await ensureOnStep2(page);
    await maybeDismissRouteCoachmark(page);

    // Именно input фото-дропзоны «точки из EXIF»: загрузчик GPX/KML и
    // фото ручной точки живут вне `#markers-list-panel` и не могут перехватить
    // тестовое изображение.
    const photoInput = page
      .locator('#markers-list-panel')
      .locator('input[type="file"][accept*="image"]')
      .first();

    // На mobile web список точек начинает свёрнутым и не монтирует свой file input.
    // Desktop сразу рисует панель, поэтому toggle там не нужен.
    if ((await photoInput.count()) === 0) {
      const showPointsButton = page
        .getByRole('button', { name: /^Показать точки \(\d+\)$/i })
        .first();
      await expect(showPointsButton).toBeVisible({ timeout: 10_000 });
      await showPointsButton.click();
      await expect(
        page.getByRole('button', { name: /^Скрыть точки \(\d+\)$/i }).first(),
      ).toBeVisible();
    }
    await expect(photoInput).toBeAttached({ timeout: 10_000 });
    const saveResponsePromise = page.waitForResponse(
      (response) => {
        const request = response.request();
        if (
          request.method() !== 'PUT' ||
          !response.url().includes('/travels/upsert/') ||
          response.status() !== 200
        ) {
          return false;
        }
        try {
          const body = JSON.parse(request.postData() ?? '{}');
          const payload = body?.data ?? body;
          return Array.isArray(payload?.coordsMeTravel) && payload.coordsMeTravel.length > 0;
        } catch {
          return false;
        }
      },
      { timeout: 30_000 },
    );
    await photoInput.setInputFiles({
      name: 'gps-photo.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer,
    });

    await expect(page.locator('text=Точек: 1')).toBeVisible({ timeout: 15_000 });
    const markerCard = page.locator('#marker-0');
    const markerImage = markerCard.locator('img:not([aria-hidden="true"])').first();
    await expect(markerCard.getByText('Есть фото', { exact: true })).toBeVisible({ timeout: 15_000 });
    await markerCard.scrollIntoViewIfNeeded();
    await expectDecodedImage(markerImage, 'temporary');

    const firstUploadedImageFailure = page.waitForResponse(
      (response) =>
        response.url() === uploadedServerImage && response.status() === 503,
      { timeout: 15_000 },
    );
    releaseUploadResponse();

    await saveResponsePromise;

    await expect
      .poll(() => seenUpload, { timeout: 15_000 })
      .toBe(true);

    expect(seenUpload).toBe(true);
    expect(uploadedPointId).toBeTruthy();
    expect(capturedUpsertPayload).toBeTruthy();
    expect(capturedUpsertPayload?.coordsMeTravel?.length).toBeGreaterThan(0);
    // Локальное превью на сервер не уходит...
    expect(String(capturedUpsertPayload?.coordsMeTravel?.[0]?.image ?? '')).not.toMatch(/^blob:/i);
    // ...и на его место НЕ подставляется чужая картинка: ни обложка маршрута,
    // ни og-default (#1182 — именно так в БД попадали вечные 404).
    const sentPoints = JSON.stringify(capturedUpsertPayload?.coordsMeTravel ?? []);
    expect(sentPoints).not.toContain(fallbackPointImage);
    expect(sentPoints).not.toContain('og-default');

    await firstUploadedImageFailure;
    await expect(markerImage).toHaveCount(0, { timeout: 500 });
    const neutralPlaceholder = markerCard.locator('div[aria-hidden="true"]').first();
    await expect(neutralPlaceholder).toBeVisible();
    const neutralPlaceholderState = await neutralPlaceholder.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        backgroundColor: window.getComputedStyle(node).backgroundColor,
      };
    });
    expect(neutralPlaceholderState.width).toBeGreaterThan(0);
    expect(neutralPlaceholderState.height).toBeGreaterThan(0);
    expect(neutralPlaceholderState.backgroundColor).not.toBe('rgb(0, 0, 0)');
    expect(neutralPlaceholderState.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');

    await expect(markerCard.getByText('Есть фото', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expectDecodedImage(markerImage, 'server', uploadedServerImage);
    expect(servedUploadedImageRequests).toBeGreaterThanOrEqual(2);

    await markerCard.getByRole('button', { name: 'Редактировать', exact: true }).click();
    await expect(page.getByText(/^\u0422очка #1\b/)).toBeVisible({ timeout: 10_000 });
    const editImageField = page.getByText('Изображение точки', { exact: true }).locator('..');
    await expectDecodedImage(editImageField.locator('img:not([aria-hidden="true"])').first(), 'server', uploadedServerImage);

    await page.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(page.getByText('Изображение точки', { exact: true })).toBeHidden();
    await expectDecodedImage(markerImage, 'server', uploadedServerImage);

    await page.screenshot({
      path: resolve(evidenceDir, `point-photo-${viewport}.png`),
      fullPage: true,
    });

    expect(httpErrors).toEqual([`GET ${uploadedServerImage} — 503`]);
    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    const expectedImageLoadErrors = consoleErrors.filter((message) =>
      /Failed to load resource: the server responded with a status of 503/i.test(message),
    );
    const unexpectedConsoleErrors = consoleErrors.filter(
      (message) => !expectedImageLoadErrors.includes(message),
    );
    expect(expectedImageLoadErrors.length).toBeLessThanOrEqual(1);
    expect(unexpectedConsoleErrors).toEqual([]);
  };

  test.describe('фото точки на desktop web', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('показывается до и после сохранения', async ({ page }) => {
      await verifyPointPhotoUpload(page, 'desktop');
    });
  });

  test.describe('фото точки на mobile web', () => {
    test.use({
      ...pixel7MobileWeb,
      viewport: { width: 390, height: 844 },
    });

    test('фото точки показывается до и после сохранения', async ({ page }) => {
      await verifyPointPhotoUpload(page, 'mobile');
    });
  });

});

test.describe('Валидация и ошибки', () => {
  test.beforeEach(async ({ page }) => {
    // Ensure stable state for this suite (mocks + no draft dialogs).
    await page.addInitScript(() => {
      try {
        // Prevent draft recovery dialog from blocking interactions.
        window.localStorage.removeItem('metravel_travel_draft_new');
        Object.keys(window.localStorage)
          .filter((k) => k.startsWith('metravel_travel_draft_'))
          .forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // ignore
      }
    });

    await installDraftRecoveryAutoDismiss(page);
    await maybeMockTravelUpsert(page);
    await maybeMockTravelFilters(page);
    await maybeMockAddressSearch(page);
    await maybeLogin(page);
    await page.goto('/');
  });

  test('должен перейти к маршруту и показать ошибки текущего шага без обязательных данных', async ({ page }) => {
    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Навигация по шагам свободная: неполный шаг 1 не блокирует переход.
    await clickNext(page);

    // После перехода на маршрут показываются ошибки текущего шага.
    await expect(page.locator('text=/\\d+ (ошибка|ошибки)/i')).toBeVisible();
    await expect(page.getByText('Точки маршрута обязательны для заполнения')).toBeVisible();
    await expect(page.getByText('Страны маршрута обязательны для заполнения')).toBeVisible();
    await expect(page.getByPlaceholder(/Поиск места/)).toBeVisible();
  });

  test('должен показать предупреждения на шаге публикации', async ({ page }) => {
    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Минимально заполняем
    await fillMinimumValidBasics(page, 'Тестовое путешествие');

    // Для этого теста важно наличие предупреждений в UI, а не успешное сохранение на бекенде.
    // Поэтому ожидание автосохранения делаем best-effort.
    await waitForAutosaveOk(page).catch(() => null);

    // Переходим сразу к публикации (если возможно)
    const gotoPublishMilestone = page.locator('[aria-label^="Перейти к шагу 6"]').first();
    if (await gotoPublishMilestone.isVisible().catch(() => false)) {
      await gotoPublishMilestone.click();
    } else {
      // Fallback: click next buttons until publish step is reached.
      for (let i = 0; i < 6; i++) {
        const next = page.locator(
          'button:has-text("Далее"), button:has-text("К медиа"), button:has-text("К деталям"), button:has-text("К публикации")'
        );
        if (await next.first().isVisible().catch(() => false)) {
          await next.first().click();
          await page.waitForLoadState('domcontentloaded').catch(() => null);
        }
      }
    }

    // На шаге публикации рекомендации могут называться иначе (например: "Качество заполнения",
    // "Рекомендации для улучшения"). Проверяем наличие блока рекомендаций.
    await expect(
      page.locator('text=/Качество заполнения|Рекомендации для улучшения|Требует улучшения/i').first()
    ).toBeVisible({ timeout: 30_000 });
  });

  test('должен сохранить точку без фото (автосохранение v2)', async ({ page }) => {
    await page.goto('/travel/new');
    await ensureCanCreateTravel(page);

    // Заполняем название
    await fillMinimumValidBasics(page, 'Тест без фото');
    await clickNext(page);

    // Добавляем точку без фото через поиск
    await page.fill('[placeholder*="Поиск места"]', 'Тбилиси');
    // #4449: кириллица ищется явным поиском по Enter, подсказок на лету нет.
    await page.press('[placeholder*="Поиск места"]', 'Enter');
    await page.waitForSelector('text=Тбилиси', { timeout: 5000 });
    await page.click('text=Тбилиси >> nth=0');

    // Ждем автосохранение
    await waitForAutosaveOk(page);

    // Проверяем что нет ошибки "field may not be blank"
    await expect(page.locator('text=/field may not be blank|поле не может быть пустым/i')).not.toBeVisible();
  });
});

test.describe('Адаптивность (Mobile)', () => {
  test('должен работать на мобильных устройствах', async ({ page }) => {
    // Устанавливаем mobile размер
    await page.setViewportSize({ width: 375, height: 667 });

    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);

    // Проверяем что милестоны скрыты на mobile
    await expect(page.locator('[aria-label^="Перейти к шагу 1"]')).not.toBeVisible();

    // Проверяем что основной контент виден
    await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible();

    await fillMinimumValidBasics(page, 'Mobile тестовое путешествие');

    // On mobile UI may hide text; assert action buttons via accessible names.
    const saveButton = page
      .getByRole('button', { name: /сохранить/i })
      .or(page.locator('button[aria-label*="Сохранить"]'));
    const quickDraftButton = page
      .getByRole('button', { name: /быстрый черновик/i })
      .or(page.getByRole('menuitem', { name: /быстрый черновик/i }))
      .or(page.locator('[aria-label*="Быстрый черновик"]'));
    if (!(await quickDraftButton.first().isVisible().catch(() => false))) {
      await openWizardActionMenu(page).catch(() => null);
    }

    // Any of these can exist depending on current wizard state.
    const anyVisible = await Promise.all([
      saveButton.first().isVisible().catch(() => false),
      quickDraftButton.first().isVisible().catch(() => false),
    ]);
    expect(anyVisible.some(Boolean)).toBeTruthy();
    await expect(page.locator('text=/Далее: Маршрут/')).toBeVisible();
  });
});

test.describe('Регрессии: web стабильность wizard', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(seedNecessaryConsent);
    await page.addInitScript(() => {
      try {
        window.localStorage.removeItem('metravel_travel_draft_new');
        // This suite targets the point editor. Suppress the unrelated delayed
        // Android install prompt so its Animated.timing does not pollute the
        // editor console guard on a cold Metro build.
        window.localStorage.setItem(
          'metravel_app_install_hint_v1',
          JSON.stringify({ installClickedAt: Date.now() }),
        );
        Object.keys(window.localStorage)
          .filter((k) => k.startsWith('metravel_travel_draft_'))
          .forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // ignore
      }
    });
    await installDraftRecoveryAutoDismiss(page);
    await maybeMockTravelUpsert(page);
    await maybeMockTravelFilters(page);
    await maybeMockAddressSearch(page);
    await maybeLogin(page);
  });

  test('не должен логировать Maximum update depth при выборе места через поиск', async ({ page }) => {
    const guard = installNoConsoleErrorsGuard(page);

    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);

    await page.getByPlaceholder('Например: Неделя в Грузии').fill('E2E: depth regression');
    await fillRichDescription(page, 'Описание для e2e: достаточно длинное, чтобы пройти шаг 1. '.repeat(3));
    await clickNext(page);
    await ensureOnStep2(page);
    await maybeDismissRouteCoachmark(page);

    await page.fill('[placeholder*="Поиск места"]', 'Париж');
    // #4449: кириллица ищется явным поиском по Enter, подсказок на лету нет.
    await page.press('[placeholder*="Поиск места"]', 'Enter');
    const paris = page.locator('text=/Париж/i').first();
    await paris.waitFor({ state: 'visible', timeout: 10_000 });
    await paris.click();

    await expect(page.getByText(/Точек:\s*1/)).toBeVisible({ timeout: 10_000 });
    guard.assertNoErrorsContaining('Maximum update depth exceeded');
  });

  test('превью должно открываться на шаге 2 (иконка глаз)', async ({ page }) => {
    await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
    await ensureCanCreateTravel(page);

    await page.getByPlaceholder('Например: Неделя в Грузии').fill('E2E: preview from step 2');
    await fillRichDescription(page, 'Описание для e2e: достаточно длинное, чтобы пройти шаг 1. '.repeat(3));
    await clickNext(page);
    await ensureOnStep2(page);

    await clickWizardMenuAction(page, 'travel-wizard-preview', /показать превью|превью/i);
    const dialog = page.getByText('Превью карточки', { exact: true });
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    const close = page.locator('[aria-label="Закрыть превью"]').first();
    if (await close.isVisible().catch(() => false)) {
      await close.click({ timeout: 10_000 }).catch(async () => {
        await close.click({ timeout: 10_000, force: true }).catch(() => null);
      });
    }
    if (await dialog.isVisible().catch(() => false)) {
      // Fallback: overlays can intercept clicks.
      await page.mouse.click(5, 5).catch(() => null);
    }
    if (await dialog.isVisible().catch(() => false)) {
      await page.keyboard.press('Escape').catch(() => null);
    }
    await expect(dialog).toBeHidden({ timeout: 10_000 });
  });

  test('выбор категории точки должен отображаться после закрытия модалки', async ({ page }) => {
    await verifyPointCategoryEditorStability(page);
  });

  test.describe('обновление категорий при возврате — desktop web', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('новая категория появляется без смены шага и потери правок', async ({ page }) => {
      await verifyPointCategoryRefreshOnReturn(page, 'desktop');
    });
  });

  test.describe('обновление категорий при возврате — mobile web', () => {
    test.use({ ...pixel7MobileWeb, viewport: { width: 390, height: 844 } });

    test('новая категория появляется без смены шага и потери правок', async ({ page }) => {
      await verifyPointCategoryRefreshOnReturn(page, 'mobile');
    });
  });

  test.describe('mobile web', () => {
    test.use(pixel7MobileWeb);

    test('редактор категории точки не входит в commitLayout-цикл', async ({ page }) => {
      await verifyPointCategoryEditorStability(page);
    });
  });
});
