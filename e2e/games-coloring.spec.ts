import { test, expect } from './fixtures'
import { seedNecessaryConsent } from './helpers/storage'
import { viewportProfile } from './helpers/mobileProfile'

const revision = 'route-tasks-01-ac2549851e0c'
const media = `/travel-games-media/${revision}`
const manifest = { schemaVersion: 1, revision, coloringIndexUrl: `${media}/coloring-index.json`, collections: [], decks: [], quizzes: [] }
const sheets = ['lida', 'nesvizh'].map(id => ({
  id, travelId: id === 'lida' ? 200 : 201, placeTitle: id,
  previewUrl: `${media}/${id}.webp`, pdfUrl: `${media}/${id}-a4.pdf`,
}))
// Deterministic two-region rasterization for testing controls. Publication quality is
// separately checked against all nine real public images; no fixture ships in the app.
const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720"><rect width="720" height="720" fill="white"/><path d="M360 0 V720" stroke="black" stroke-width="8"/></svg>'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`@smoke an interactive coloring sheet paints, undoes, clears and saves PNG offline at ${viewport.width}px (#4298)`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, acceptDownloads: true, ...viewportProfile(viewport, viewport.width === 390) })
    try {
      await context.addInitScript(seedNecessaryConsent)
      await context.addInitScript(() => localStorage.setItem('@metravel/locale-preference:v1', JSON.stringify({
        version: 1, mode: 'explicit', locale: 'ru',
      })))
      await context.route('**/api/games/activities/**', route => route.fulfill({ status: 404, json: { detail: 'Not found.' } }))
      await context.route('**/api/games/activities/?*', route => route.fulfill({ json: { count: 0, results: [] } }))
      await context.route('**/travel-games-media/manifest.json', route => route.fulfill({ json: manifest }))
      await context.route(`**${media}/coloring-index.json`, route => route.fulfill({ json: { schemaVersion: 1, sheets } }))
      await context.route(`**${media}/*.webp`, route => route.fulfill({ body: drawing, contentType: 'image/svg+xml' }))
      const page = await context.newPage()
      await page.goto('/games/raskraska-nesvizh', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('button', { name: /Скачать лист/ })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Раскрасить на экране' })).toHaveCount(0)

      await page.goto('/games/raskraska-lida', { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'Раскрасить на экране' }).click()
      const canvas = page.getByTestId('game-coloring-canvas')
      await expect(canvas).toBeVisible()
      const sample = () => canvas.evaluate((element: HTMLCanvasElement) =>
        Array.from(element.getContext('2d')!.getImageData(180, 180, 1, 1).data))
      await expect.poll(sample).toEqual([255, 255, 255, 255])
      await page.getByRole('radio', { name: 'Жёлтый' }).click()
      const bounds = await canvas.boundingBox()
      if (bounds === null) throw new Error('No coloring canvas layout')
      const position = { x: bounds.width / 4, y: bounds.height / 4 }
      await canvas.click({ position })
      await expect.poll(sample).toEqual([255, 223, 91, 255])
      await page.getByRole('button', { name: 'Отменить' }).click()
      await expect.poll(sample).toEqual([255, 255, 255, 255])

      await context.setOffline(true)
      await canvas.click({ position })
      await expect.poll(sample).toEqual([255, 223, 91, 255])
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Сохранить картинку' }).click()
      expect((await download).suggestedFilename()).toBe('metravel-lida.png')

      await page.getByRole('button', { name: 'Очистить', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Очистить раскраску?' })
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Очистить', exact: true }).click()
      await expect.poll(sample).toEqual([255, 255, 255, 255])
    } finally { await context.close() }
  })
}
