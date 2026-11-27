import { defineConfig } from '@playwright/test';
import { config } from './src/config';

export default defineConfig({
  testDir: './tests',
  // AI-driven steps on Salesforce are slow; one test case can take several minutes.
  timeout: 30 * 60 * 1000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  // Salesforce test data is shared, so run one test case at a time by default.
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'results/results.json' }]],
  use: {
    baseURL: config.SF_BASE_URL,
    headless: !config.HEADED,
    channel: config.BROWSER_CHANNEL || undefined,
    viewport: { width: 1600, height: 900 },
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'zephyr',
      testMatch: /zephyr\.spec\.ts/,
      dependencies: ['setup'],
      // The setup project creates this file before the tests start.
      use: { storageState: config.paths.authState },
    },
  ],
});
