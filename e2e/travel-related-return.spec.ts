import { build, type Plugin } from 'esbuild'
import { resolve } from 'node:path'
import { test, expect, type Locator, type Page } from '@playwright/test'
import { viewportProfile } from './helpers/mobileProfile'

const origin = 'https://related-return.test'
const source = '/travels/related-fixture-source'
const target = '/travels/related-fixture-target'

const articleRuntimeFixture: Plugin = {
  name: 'related-routes-minimal-article-runtime',
  setup(bundle) {
    // The selective SPA CI has no SSR link graph. Use the actual link block
    // and related-return code, supplying only router and unrelated chrome.
    const stubs: Record<string, string> = {
      'expo-router': `
        import React from 'react';
        export function Link({href,onPress,...props}) {
          return React.createElement('a', {...props, href, onClick(event) {
            onPress?.(event);
            if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            history.pushState({id:href}, '', href);
            window.dispatchEvent(new Event('fixture-route'));
          }});
        } `,
      'react-native': 'export const Platform = { OS: "web" }',
      '@/i18n/LocaleProvider': 'export const useTranslation = () => ({ t: () => "Related routes" })',
      // The real hook starts the i18n runtime and with it expo-asset.
      '@/i18n/useLocaleRevision': 'export const useLocaleRevision = () => "ru"',
      '@/utils/questAdapters': 'export const adaptMeta = value => value',
      '@/hooks/useTrackedImpression': 'const ref = () => {}; export const useTrackedImpression = () => ({ ref })',
      '@/utils/growthFunnelAnalytics': 'export const trackRelatedLinksClicked = () => {}; export const trackRelatedLinksImpression = () => {};',
      // The localized quest labels read the API; the fixture graph has no quests.
      '@/api/queryKeys': 'export const queryKeys = {}',
      '@/api/questArticleLabels': 'export const fetchQuestArticleCityLabels = async () => []',
      '@/utils/questLocaleHubs': 'export const areQuestLocaleHubsPublished = () => false',
      './QuestForCityMatches': 'export const QuestForCityMatches = () => null',
      '@/components/quests/questCoverTileGeometry': 'export const QUEST_TILE_MEDIA_SIZE = 120, QUEST_TILE_MEDIA_SIZE_COMPACT = 64;',
    }
    bundle.onResolve({ filter: /^(?:expo-router|react-native|@\/i18n\/(?:LocaleProvider|useLocaleRevision)|@\/api\/(?:queryKeys|questArticleLabels)|@\/utils\/(?:questAdapters|questLocaleHubs|growthFunnelAnalytics)|@\/hooks\/useTrackedImpression|\.\/QuestForCityMatches|@\/components\/quests\/questCoverTileGeometry)$/ }, ({ path }) =>
      ({ path, namespace: 'related-route-fixture' }))
    bundle.onLoad({ filter: /.*/, namespace: 'related-route-fixture' }, ({ path }) =>
      ({ contents: stubs[path], resolveDir: process.cwd() }))
  },
}

let client: string
test.beforeAll(async () => {
  const result = await build({
    absWorkingDir: process.cwd(),
    entryPoints: [resolve('e2e/fixtures/travelRelatedReturnBrowser.tsx')],
    bundle: true,
    write: false,
    jsx: 'automatic',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [articleRuntimeFixture],
  })
  client = result.outputFiles[0].text
})

async function openArticle(page: Page, navigationApi: boolean) {
  if (!navigationApi) await page.addInitScript(() => {
    Object.defineProperty(window, 'navigation', { value: undefined, configurable: true })
  })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
    if (url.pathname === '/app.js') return route.fulfill({ contentType: 'application/javascript', body: client })
    if (url.pathname === source) {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script src="/app.js"></script>' })
    }
    return route.abort()
  })
  await page.goto(origin + source)
  return page.getByRole('navigation', { name: 'Related routes' }).getByRole('link', { name: 'Related destination' })
}

async function geometry(link: Locator) {
  return link.evaluate(element => {
    const owner = element.closest<HTMLElement>('[data-testid="travel-details-scroll"]')!
    return { top: element.getBoundingClientRect().top - owner.getBoundingClientRect().top, scroll: owner.scrollTop }
  })
}

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' })

for (const width of [390, 1440]) {
  const mobile = width === 390
  test.describe(`Related article return at ${width}px`, () => {
    test.use(viewportProfile({ width, height: 820 }, mobile))
    test('@smoke Back places the selected related link in view with keyboard-only focus (#3665)', async ({ page }) => {
      const link = await openArticle(page, true)
      await link.scrollIntoViewIfNeeded()
      const before = await geometry(link)
      expect(before.scroll).toBeGreaterThan(1000)

      if (mobile) await link.tap()
      else await link.press('Enter')
      await expect(page).toHaveURL(origin + target)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Related destination')
      await expect(page.getByTestId('travel-details-scroll')).toHaveJSProperty('scrollTop', 0)
      await page.goBack()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Source route')
      expect(await page.evaluate(() => history.state?.metravelRelatedTravelReturn?.to)).toBe(origin + target)
      await expect.poll(async () => Math.abs((await geometry(link)).top - before.top)).toBeLessThan(6)
      await expect.poll(async () => (await geometry(link)).scroll).toBeGreaterThan(1000)
      if (mobile) await expect(link).not.toBeFocused()
      else await expect(link).toBeFocused()

      // Real reader input cancels position restoration, even if the graph
      // refreshes and the link block re-renders within the restoration window.
      await link.hover()
      await page.mouse.wheel(0, -300)
      await expect.poll(async () => (await geometry(link)).scroll).toBeLessThan(before.scroll - 100)
      await page.locator('#update-graph').evaluate((button: HTMLButtonElement) => button.click())
      await expect(page.getByRole('link', { name: 'Late related route' })).toBeAttached()
      await expect.poll(async () => (await geometry(link)).scroll).toBeLessThan(before.scroll - 100)
    })
  })
}

test('@smoke legacy browser restores direct Back but not a skipped related entry (#3665)', async ({ page }) => {
  const link = await openArticle(page, false)
  await link.click()
  await expect(page).toHaveURL(origin + target)
  await page.goBack()
  expect(await page.evaluate(() => history.state?.metravelRelatedTravelReturn?.to)).toBe(origin + target)
  await expect.poll(async () => (await geometry(link)).scroll).toBeGreaterThan(1000)
  await link.click()
  await page.getByRole('link', { name: 'Go to unrelated destination' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Unrelated destination')
  await page.evaluate(() => history.go(-2))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Source route')
  await expect(page.getByTestId('travel-details-scroll')).toHaveJSProperty('scrollTop', 0)
  await expect(link).not.toBeFocused()
})
