import { defineConfig } from '@playwright/test';

// Kept outside the default testDir on purpose. No global session setup,
// web-server startup, retries, or parallel lanes for this cold guest probe.
export default defineConfig({
  testDir: '.',
  testMatch: 'travel-comments-cls.spec.ts',
  forbidOnly: true,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  globalTimeout: 45 * 60_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '../playwright-report/travel-comments-cls' }]],
  outputDir: '../test-results/travel-comments-cls',
  use: { browserName: 'chromium', trace: 'off', video: 'off' },
});
