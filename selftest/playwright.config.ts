import { defineConfig } from '@playwright/test';

/** Offline checks of the framework itself (no Salesforce, no AI calls). Run: npm run selftest */
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.selftest\.ts/,
  reporter: 'list',
  use: { headless: true, launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} },
});
