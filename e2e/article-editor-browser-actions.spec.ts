import { Buffer } from 'node:buffer';
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { ensureAuthedStorageFallback, mockFakeAuthApis } from './helpers/auth';
import { dismissConsentBanner } from './helpers/consentBanner';

const tinyPngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAAWgmWQ0AAAAASUVORK5CYII=',
  'base64'
);

const uploadedImageUrl = 'https://example.com/e2e-editor-upload.png';
const draftTravelId = 7100;
const fixtureOwnerId = 1;
const upsertPatterns = [
  '**/api/travels/upsert/**',
  '**/api/travels/upsert/',
  '**/travels/upsert/**',
  '**/travels/upsert/',
];

async function mockTravelUpsert(page: Page) {
  let nextId = draftTravelId;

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
      const id = payload?.id ?? nextId++;

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...payload,
          id,
          userIds: String(fixtureOwnerId),
          user: { id: fixtureOwnerId, name: 'E2E User' },
          name: payload?.name ?? 'E2E Article Editor Travel',
        }),
      });
    });
  }
}

async function mockImageUpload(page: Page) {
  await page.route('**/api/upload**', async (route) => {
    if (route.request().method().toUpperCase() !== 'POST') {
      await route.fallback();
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ url: uploadedImageUrl }),
    });
  });
}

async function mockDraftDetail(page: Page) {
  const expectedPath = `/api/travels/${draftTravelId}`;
  await page.context().route((url) => url.pathname.replace(/\/+$/, '') === expectedPath, async (route) => {
    const request = route.request();
    if (request.method() !== 'GET' || request.resourceType() === 'document') {
      await route.fallback();
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: draftTravelId,
        userIds: String(fixtureOwnerId),
        user: { id: fixtureOwnerId, name: 'E2E User' },
        slug: String(draftTravelId),
        name: 'E2E Article Editor',
        description: '<p>Draft preview body</p>',
        publish: false,
        moderation: false,
        gallery: [],
        travelAddress: [],
        coordsMeTravel: [],
      }),
    });
  });
}

// A popup is a new document and does not inherit page.route() handlers.
// The same verified, non-superuser fixture owns both documents. Match only
// the auth hydration reads for this scenario; never bypass the editor access check.
async function mockDraftPreviewAuth(page: Page) {
  const values = new Map<string, unknown>([
    ['/api/user/me/', { id: fixtureOwnerId, terms_accepted_current: true }],
    ['/api/user/blocked/', []],
    ['/api/subscribe/status/', { subscribed: false, email: '' }],
    ['/api/user/me/verifications/', {}],
    [`/api/user/${fixtureOwnerId}/profile/`, { id: fixtureOwnerId, user: fixtureOwnerId, first_name: 'E2E', last_name: 'User', avatar: null }],
  ]);
  await page.context().route(url => values.has(url.pathname), async route => {
    if (route.request().method() !== 'GET') return route.fallback();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(values.get(new URL(route.request().url()).pathname)) });
  });
}

async function openWizard(page: Page) {
  await mockFakeAuthApis(page);
  await ensureAuthedStorageFallback(page, { userId: String(fixtureOwnerId), isSuperuser: false });
  await mockTravelUpsert(page);
  await mockImageUpload(page);
  // Author previews open a second page through the editor shell. Its dictionary
  // reads must use the same fixture rather than falling through to the backend.
  await page.context().route((url) => /^\/(?:api\/)?(?:getFiltersTravel|countries)\/?$/.test(url.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const countries = route.request().url().includes('/countries');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(countries
        ? [{ country_id: 112, title_ru: 'Беларусь', country_code: 'BY' }]
        : { categories: [], transports: [], companions: [], complexity: [], month: [], over_nights_stay: [], categoryTravelAddress: [], sortings: [] }),
    });
  });

  await page.goto('/travel/new', { waitUntil: 'domcontentloaded' });
  await dismissConsentBanner(page);
  await page.waitForFunction(
    () => !document.body?.innerText?.includes('Bundling...') && !document.body?.innerText?.includes('Загрузка...'),
    undefined,
    { timeout: 60_000 }
  ).catch(() => null);
  await expect(page.getByPlaceholder('Например: Неделя в Грузии')).toBeVisible({ timeout: 60_000 });
}

function getEditorActivationTarget(page: Page) {
  return page.locator('.ql-editor').first().or(page.getByText('Загрузка…').first());
}

async function ensureEditorLoaded(page: Page) {
  const editor = page.locator('.ql-editor').first();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (await editor.isVisible().catch(() => false)) return editor;
    const target = getEditorActivationTarget(page);
    await expect(target).toBeVisible({ timeout: 20_000 });
    await target.click({ force: true }).catch(() => null);
    await page.waitForTimeout(1500);
  }

  await expect(editor).toBeVisible({ timeout: 30_000 });
  return editor;
}

async function typeInEditor(page: Page, text: string) {
  const editor = await ensureEditorLoaded(page);
  await editor.click({ force: true });
  await editor.fill(text);
  await expect.poll(async () => ((await editor.textContent()) || '').trim(), { timeout: 10_000 }).toContain(text);
  return editor;
}

async function selectAllEditorText(page: Page) {
  const editor = page.locator('.ql-editor').first();
  await editor.click({ force: true });
  await page.keyboard.press('ControlOrMeta+A');
}

async function clickQuillToolbarButton(page: Page, selector: string) {
  const button = page.locator(`.ql-toolbar button${selector}`).last();
  await expect(button).toBeAttached({ timeout: 10_000 });

  try {
    await button.click({ force: true });
    return;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('outside of the viewport')) throw error;
  }

  await button.evaluate((node: HTMLElement) => node.click());
}

async function pressVisibleButton(button: ReturnType<Page['getByRole']>) {
  await expect(button).toBeVisible({ timeout: 10_000 });

  try {
    await button.click({ force: true });
    return;
  } catch {
    await button.evaluate((node: HTMLElement) => node.click());
  }
}

test.describe('ArticleEditor browser actions', () => {
  test.beforeEach(async ({ page }) => {
    await openWizard(page);
    await page.getByPlaceholder('Например: Неделя в Грузии').fill('E2E Article Editor');
  });

  test('switches between rich text, HTML mode and fullscreen without losing content', async ({ page }) => {
    const text = 'Smoke editor text for html and fullscreen';
    await typeInEditor(page, text);

    const htmlToggle = page.getByRole('button', { name: /показать html-код/i }).last();
    await pressVisibleButton(htmlToggle);
    const htmlTextarea = page.locator('textarea').last();
    if (!(await htmlTextarea.isVisible({ timeout: 1_000 }).catch(() => false))) {
      await htmlToggle.evaluate((node: HTMLElement) => node.click());
    }
    await expect(htmlTextarea).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /скрыть html-код/i }).last()).toBeVisible({ timeout: 10_000 });

    await pressVisibleButton(page.getByRole('button', { name: /скрыть html-код/i }).last());

    const editor = page.locator('.ql-editor').first();
    await expect(editor).toBeVisible({ timeout: 10_000 });
    await expect(editor).toContainText(text);

    const fullscreenButton = page.locator('[aria-label="Перейти в полноэкранный режим"]').last();
    await expect(fullscreenButton).toBeVisible({ timeout: 10_000 });
    await fullscreenButton.click({ force: true });
    const exitFullscreenButton = page.locator('[aria-label="Выйти из полноэкранного режима"]').last();
    await expect(exitFullscreenButton).toBeVisible({ timeout: 10_000 });
    await exitFullscreenButton.evaluate((node: HTMLElement) => node.click());
    await expect(page.locator('[aria-label="Перейти в полноэкранный режим"]').last()).toBeVisible({ timeout: 10_000 });
    await expect(editor).toContainText(text);
  });

  test('opens the saved draft for its author on desktop and mobile web', async ({ page }, testInfo) => {
    await mockDraftDetail(page);
    await mockDraftPreviewAuth(page);

    await page.getByTestId('travel-wizard-save').click({ force: true });
    await expect(page).toHaveURL(
      (url) => url.pathname === '/travel/new' && url.searchParams.get('id') === String(draftTravelId),
      { timeout: 20_000 },
    );

    const editorUrl = page.url();
    const documentResponses: Array<{ url: string; status: number }> = [];
    const detailStatuses = new Map<Page, number[]>();
    const popupIdentity = new Map<Page, Promise<{ id?: number; terms_accepted_current?: boolean }>>();
    const draftRuntimeErrors: string[] = [];
    const context = page.context();

    context.on('response', (response) => {
      const request = response.request();
      const url = new URL(response.url());
      if (request.resourceType() === 'document') {
        documentResponses.push({ url: response.url(), status: response.status() });
      }
      if (
        url.pathname.replace(/\/+$/, '') === `/api/travels/${draftTravelId}` &&
        request.resourceType() !== 'document'
      ) {
        const requestPage = request.frame().page();
        detailStatuses.set(requestPage, [...(detailStatuses.get(requestPage) ?? []), response.status()]);
      }
      if (request.method() === 'GET' && url.pathname === '/api/user/me/' && response.status() === 200) {
        const requestPage = request.frame().page();
        if (requestPage !== page) popupIdentity.set(requestPage, response.json());
      }
    });
    context.on('page', (draftPage) => {
      draftPage.on('console', (message) => {
        const text = message.text();
        // Chromium reports unrelated background API failures as an opaque console
        // resource error. The document and draft-detail responses are asserted below
        // with their URLs/statuses; keep this bucket for actionable app/runtime errors.
        if (message.type() === 'error' && !text.startsWith('Failed to load resource:')) {
          draftRuntimeErrors.push(text);
        }
      });
      draftPage.on('pageerror', (error) => draftRuntimeErrors.push(error.message));
    });

    for (const surface of ['desktop', 'mobile'] as const) {
      if (surface === 'mobile') {
        await page.setViewportSize({ width: 390, height: 844 });
      }

      const more = page.getByTestId('travel-wizard-more');
      await expect(more).toBeVisible();
      await more.click();
      const openTravelAction = page.getByRole(surface === 'desktop' ? 'menuitem' : 'button', {
        name: 'Открыть путешествие',
      });
      await expect(openTravelAction).toBeVisible();
      const [newTab] = await Promise.all([
        context.waitForEvent('page', { timeout: 20_000 }),
        openTravelAction.click(),
      ]);

      // The tab opens synchronously as `about:blank`, then uses an exported editor
      // shell and switches to detail without a second server-filtered document request.
      await newTab.waitForURL(new RegExp(`/travels/${draftTravelId}$`), { timeout: 20_000 });

      // The authenticated SPA requests the draft by numeric id after bootstrapping.
      expect(new URL(newTab.url()).pathname).toBe(`/travels/${draftTravelId}`);
      await expect(newTab.getByText('Draft preview body')).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => await popupIdentity.get(newTab), { timeout: 15_000 }).toMatchObject({
        id: fixtureOwnerId, terms_accepted_current: true,
      });
      expect(detailStatuses.get(newTab)).toEqual([200]);
      await newTab.screenshot({
        path: testInfo.outputPath(`author-draft-preview-${surface}.png`),
        fullPage: false,
      });
      expect(page.url()).toBe(editorUrl);
      await newTab.close();
      await expect(page.getByTestId('travel-wizard-more')).toBeVisible();
      await expect(page.getByLabel('Нет доступа к редактированию')).toHaveCount(0);
    }

    const bootstrapDocuments = documentResponses.filter(({ url }) => {
      const parsed = new URL(url);
      return parsed.pathname === '/travel/new' && parsed.searchParams.get('previewTravel') === String(draftTravelId);
    });
    expect(bootstrapDocuments).toHaveLength(2);
    expect(bootstrapDocuments.every(({ status }) => status === 200)).toBe(true);
    expect(
      documentResponses.some(({ url }) => new URL(url).pathname === `/travels/${draftTravelId}`),
    ).toBe(false);
    expect([...detailStatuses.entries()].filter(([requestPage]) => requestPage !== page).map(([, statuses]) => statuses)).toEqual([[200], [200]]);
    expect(draftRuntimeErrors).toEqual([]);
  });

  test('opens anchor modal and confirms insertion flow', async ({ page }) => {
    await typeInEditor(page, 'Anchor content');

    const anchorButton = page.getByRole('button', { name: 'Вставить якорь' }).last();
    await pressVisibleButton(anchorButton);

    const anchorInput = page.getByPlaceholder('day-3').first();
    if (!(await anchorInput.isVisible({ timeout: 1_000 }).catch(() => false))) {
      await anchorButton.evaluate((node: HTMLElement) => node.click());
    }
    await expect(anchorInput).toBeVisible({ timeout: 10_000 });
    await anchorInput.fill('day-3');
    const anchorDialog = anchorInput.locator(
      'xpath=ancestor::*[.//*[normalize-space()="Вставить якорь"]][1]'
    );
    await anchorDialog.getByRole('button', { name: 'Вставить', exact: true }).first().click({ force: true });
    await expect(anchorDialog).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('.ql-editor').first()).toBeVisible({ timeout: 10_000 });
  });

  test('opens link modal from toolbar and confirms save flow', async ({ page }) => {
    await typeInEditor(page, 'Link target text');
    await selectAllEditorText(page);

    await clickQuillToolbarButton(page, '.ql-link');
    const linkInput = page.getByPlaceholder('https://...').first();
    if (!(await linkInput.isVisible({ timeout: 1_000 }).catch(() => false))) {
      await page.locator('.ql-toolbar button.ql-link').last().evaluate((node: HTMLElement) => node.click());
    }
    await expect(linkInput).toBeVisible({ timeout: 10_000 });
    await linkInput.fill('https://example.com/editor-link');
    const linkDialog = linkInput.locator(
      'xpath=ancestor::*[.//*[normalize-space()="Ссылка"]][1]'
    );
    await linkDialog.getByRole('button', { name: 'Сохранить', exact: true }).first().click({ force: true });
    await expect(linkDialog).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('.ql-editor').first()).toBeVisible({ timeout: 10_000 });
  });

  test('formatting, clear, undo and redo buttons stay interactive after editor load', async ({ page }) => {
    const editor = await typeInEditor(page, 'Bold me please');
    await selectAllEditorText(page);

    await clickQuillToolbarButton(page, '.ql-bold');
    await page.getByRole('button', { name: 'Очистить форматирование' }).first().click({ force: true });
    await page.getByRole('button', { name: 'Отменить последнее действие' }).first().click({ force: true });
    await page.getByRole('button', { name: 'Повторить действие' }).first().click({ force: true });
    await expect(editor).toBeVisible({ timeout: 10_000 });
  });

  test('uploads image through the image button', async ({ page }) => {
    const editor = await ensureEditorLoaded(page);

    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Вставить изображение' }).first().click({ force: true });
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'editor-image-button.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer,
    });

    await expect.poll(async () => await editor.locator('img').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    await expect(editor.locator('img').last()).toHaveAttribute('src', uploadedImageUrl);
  });

  test('uploads image through drag and drop', async ({ page }) => {
    const editor = await ensureEditorLoaded(page);
    await page.waitForTimeout(750);

    await editor.evaluate((element, base64) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const file = new File([bytes], 'drop-image.png', { type: 'image/png' });
      const transfer = {
        files: [file],
        items: [{ kind: 'file', type: file.type, getAsFile: () => file }],
        types: ['Files'],
        dropEffect: 'copy',
      };
      for (const type of ['dragenter', 'dragover', 'drop']) {
        const event = new Event(type, {
          bubbles: true,
          cancelable: true,
        });
        Object.defineProperty(event, 'dataTransfer', {
          configurable: true,
          value: transfer,
        });
        element.dispatchEvent(event);
      }
    }, tinyPngBuffer.toString('base64'));

    await expect.poll(async () => await editor.locator('img').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await expect(editor.locator('img').last()).toHaveAttribute('src', uploadedImageUrl);
  });
});
