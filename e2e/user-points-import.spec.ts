import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { test, expect } from './fixtures';
import { preacceptCookies } from './helpers/navigation';
import { ensureAuthedStorageFallback, getUserId, mockFakeAuthApis } from './helpers/auth';
import JSZip from 'jszip';

type MockPoint = {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  color: string;
  status: string;
  category: string;
  source: string;
};

test.describe('User points import (mock API)', () => {
  async function openUserPoints(page: any): Promise<void> {
    await mockFakeAuthApis(page);
    await ensureAuthedStorageFallback(page);
    await page.goto('/userpoints', { waitUntil: 'domcontentloaded' });

    if (/\/login/.test(page.url())) {
      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null);
    }

    await expect(page.getByTestId('userpoints-screen').first()).toBeVisible({ timeout: 30_000 });
  }

  async function openFiltersPanelTab(page: import('@playwright/test').Page) {
    await page.getByTestId('segmented-filters').click();
    // #3134: the Filters tab has no search field; it always shows the filters.
    await expect(page.getByTestId('userpoints-filters-inline')).toBeVisible({ timeout: 30_000 });
  }

  async function openImportWizard(page: any) {
    // Open actions menu
    await page.keyboard.press('Escape').catch(() => undefined);
    await page.keyboard.press('Escape').catch(() => undefined);
    await page.waitForTimeout(150);

    // The userpoints screen is map-first; actions live in the list header.
    // The header is rendered inside the "Фильтры" tab of the side panel.
    await openFiltersPanelTab(page);
    await expect(page.getByTestId('userpoints-actions-open')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('userpoints-actions-open').click({ force: true });

    const actionsDialog = page
      .getByRole('dialog')
      .filter({ has: page.getByRole('button', { name: 'Выбрать точки', exact: true }) })
      .first();
    await actionsDialog.waitFor({ state: 'visible', timeout: 30_000 });

    await actionsDialog.getByRole('button', { name: 'Импортировать точки', exact: true }).click();
    // The menu fades out with its own "Отмена"; the wizard is the only dialog after that.
    await expect(actionsDialog).toHaveCount(0);

    // ImportWizard modal
    await expect(page.getByText('Импорт точек', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  }

  async function uploadViaFileChooser(page: any, absoluteFilePath: string) {
    // Under parallel load the filechooser event can be delayed.
    // Retry up to 2 times to handle transient timing issues.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 15_000 }),
          page.getByText('Импорт точек', { exact: true }).last().click(),
        ]);
        await chooser.setFiles(absoluteFilePath);
        return;
      } catch {
        if (attempt === 2) throw new Error(`File chooser did not open after 3 attempts for ${absoluteFilePath}`);
        await page.waitForTimeout(500);
      }
    }
  }

  async function createTempKmzWithDocKml(kmlText: string): Promise<string> {
    const zip = new JSZip();
    zip.file('doc.kml', kmlText);
    const content = await zip.generateAsync({ type: 'nodebuffer' });
    const p = path.join(os.tmpdir(), `metravel-e2e-${Date.now()}-${Math.floor(Math.random() * 100000)}.kmz`);
    fs.writeFileSync(p, content);
    return p;
  }

  const formats = [
    {
      name: 'JSON',
      filePath: () => path.resolve(process.cwd(), 'e2e/fixtures/user-points-sample.json'),
    },
    {
      name: 'KML',
      filePath: () => path.resolve(process.cwd(), 'e2e/fixtures/user-points-sample.kml'),
    },
    {
      name: 'GeoJSON',
      filePath: () => path.resolve(process.cwd(), 'e2e/fixtures/user-points-sample.geojson'),
    },
    {
      name: 'GPX',
      filePath: () => path.resolve(process.cwd(), 'e2e/fixtures/user-points-sample.gpx'),
    },
    {
      name: 'KMZ',
      filePath: async () => {
        const kml = fs.readFileSync(path.resolve(process.cwd(), 'e2e/fixtures/user-points-sample.kml'), 'utf8');
        return createTempKmzWithDocKml(kml);
      },
    },
  ] as const;

  for (const fmt of formats) {
    test(`import wizard supports ${fmt.name}`, async ({ page }) => {
      const points: MockPoint[] = [];
      let owner: string | null = null;
      const phases: string[] = [];
      let legacyCalls = 0;
      const previewId = '00000000-0000-4000-8000-000000000001';
      const commitId = '00000000-0000-4000-8000-000000000002';
      const source = fmt.name === 'JSON' ? 'geojson' : fmt.name.toLowerCase();
      const privateHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Authorization, Cookie, X-MeTravel-Expected-Owner' };

      await page.route('**/api/user-points/**', async (route) => {
        const req = route.request();
        const url = req.url();
        const method = req.method().toUpperCase();

        if (method === 'GET' && /\/api\/user-points\/?(\?.*)?$/.test(url)) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(points) });
        }

        const pathname = new URL(url).pathname;
        if (method === 'POST' && pathname === '/api/user-points/import/') legacyCalls++;
        if (method === 'POST' && pathname === '/api/user-points/import-owner-v1/execute/') {
          expect(owner).toMatch(/^[1-9]\d*$/);
          expect(req.headers()['x-metravel-expected-owner']).toBe(owner);
          const postData = req.postData() || '';
          const isDryRun = /name="dry_run"\r\n\r\ntrue\r\n/.test(postData);
          expect(postData).toMatch(/name="dedupe_policy"\r\n\r\nskip\r\n/);
          phases.push(isDryRun ? 'preview' : 'commit');

          if (isDryRun) {
            // Server-side preview (dry-run): backend returns points_preview + summary.
            return route.fulfill({
              status: 200,
              contentType: 'application/json',
              headers: privateHeaders,
              body: JSON.stringify({
                importId: previewId,
                import_id: previewId,
                expected_owner: owner,
                dry_run: true,
                source,
                dedupe_policy: 'skip',
                points_preview: [
                  {
                    name: 'Sample point',
                    description: null,
                    latitude: 53.9,
                    longitude: 27.56,
                    address: null,
                    color: 'brown',
                    status: 'planned',
                    source,
                    original_id: null,
                    category_ids: [],
                  },
                ],
                summary: {
                  total_parsed: 1,
                  valid: 1,
                  created: 0,
                  updated: 0,
                  skipped: 0,
                  duplicates: 0,
                  warnings: [],
                  errors: [],
                },
              }),
            });
          }

          return route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: privateHeaders,
            body: JSON.stringify({ importId: commitId, import_id: commitId, expected_owner: owner,
              dry_run: false, source, dedupe_policy: 'skip', totalParsed: 1, total_parsed: 1,
              created: 1, updated: 0, skipped: 0, errors: [], summary: { total_parsed: 1,
                valid: 1, created: 1, updated: 0, skipped: 0, duplicates: 0, warnings: [], errors: [] } }),
          });
        }

        return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ detail: 'Unhandled mock route' }) });
      });

      await preacceptCookies(page);
      await openUserPoints(page);
      await expect(page.getByTestId('userpoints-screen')).toBeVisible({ timeout: 30_000 });

      owner = await getUserId(page);
      expect(owner).toMatch(/^[1-9]\d*$/);
      await openImportWizard(page);

      const absolutePath = await fmt.filePath();
      await uploadViaFileChooser(page, absolutePath);

      await expect(page.getByText('Предпросмотр данных', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/Найдено точек:\s*\d+/)).toBeVisible({ timeout: 30_000 });

      await page.getByText('Импортировать', { exact: true }).click({ timeout: 30_000 });

      await expect(page.getByText('Импорт завершен!', { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(/Создано:\s*1/)).toBeVisible({ timeout: 30_000 });

      await page.getByText('Готово', { exact: true }).click({ timeout: 30_000 });
      expect(phases).toEqual(['preview', 'commit']);
      if (fmt.name === 'GPX') {
        await openImportWizard(page);
        await expect(page.getByText('Импорт завершен!', { exact: true })).toHaveCount(0);
        await page.getByTestId('point-import-scroll').getByRole('button', { name: 'Отмена', exact: true }).click();
        await expect(page.getByTestId('point-import-scroll')).toHaveCount(0);
        await openImportWizard(page);
        expect(phases).toEqual(['preview', 'commit']);
        await uploadViaFileChooser(page, absolutePath);
        await expect(page.getByText('Предпросмотр данных', { exact: true })).toBeVisible();
        expect(phases).toEqual(['preview', 'commit', 'preview']);
      }
      expect(legacyCalls).toBe(0);

      if (fmt.name === 'KMZ') {
        try {
          fs.unlinkSync(absolutePath);
        } catch {
          // ignore
        }
      }
    });
  }
});
