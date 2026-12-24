import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';

let script: string;
test.beforeAll(async () => {
  // Bind the browser fixture to the style actually passed to the unseen
  // controls by the production component. A future wrapper regression cannot
  // leave the fixture testing a disconnected, more favorable style.
  const source = readFileSync(resolve('components/screens/roulette/RouletteScreen.tsx'), 'utf8');
  const actual = source.match(/<View style=\{styles\.(\w+)\}>\s*<Pressable\s*testID="roulette-unseen-toggle"/);
  expect(actual).not.toBeNull();
  const result = await build({
    absWorkingDir: process.cwd(), entryPoints: [resolve('e2e/fixtures/rouletteUnseenLayout.browser.tsx')],
    bundle: true, write: false, jsx: 'automatic', platform: 'browser',
    alias: { 'react-native': 'react-native-web' },
    define: { 'process.env.NODE_ENV': '"production"', ROULETTE_UNSEEN_STYLE: JSON.stringify(actual![1]) },
  });
  script = result.outputFiles[0].text;
});
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
for (const width of [390, 1440]) {
  test.describe(`Unseen roulette controls at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: width === 390 });
    test('reset retains pointer hit target after tall result cards appear (#4584)', async ({ page }) => {
      await page.route('**/*', route => route.abort());
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body,#root{margin:0;height:100%}</style><div id="root"></div>');
      await page.addScriptTag({ content: script });
      await page.getByTestId('spin').click();
      const reset = page.getByTestId('reset-seen');
      await expect(page.getByTestId('seen-count')).toHaveText('Shown: 3');
      await reset.scrollIntoViewIfNeeded();
      const hit = await reset.evaluate(node => {
        const box = node.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return { hit: !!top && node.contains(top), box: box.toJSON() };
      });
      expect(hit.hit, JSON.stringify(hit.box)).toBe(true);
      if (width === 390) await reset.tap(); else await reset.click();
      await expect(page.getByTestId('seen-count')).toHaveText('Shown: 0');
    });
  });
}
