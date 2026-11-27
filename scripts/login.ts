import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { config } from '../src/config';
import { loginWithPassword } from '../src/salesforce/login';

/**
 * Opens a browser window so you can log in to Salesforce (SSO and MFA work, because you do them yourself).
 * The session is saved to .auth/salesforce.json and reused by test runs until it expires.
 */
async function main() {
  const browser = await chromium.launch({ headless: false, channel: config.BROWSER_CHANNEL || undefined });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  console.log('Log in to Salesforce in the browser window (you have 5 minutes)...');
  await loginWithPassword(page, 5 * 60_000);
  await page.waitForLoadState('domcontentloaded');
  fs.mkdirSync(path.dirname(config.paths.authState), { recursive: true });
  await context.storageState({ path: config.paths.authState });
  console.log(`Saved Salesforce session to ${path.relative(process.cwd(), config.paths.authState)}`);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
