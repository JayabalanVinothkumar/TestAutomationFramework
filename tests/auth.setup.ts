import fs from 'node:fs';
import path from 'node:path';
import { test as setup } from '@playwright/test';
import { config } from '../src/config';
import { loginWithPassword } from '../src/salesforce/login';

const MAX_AGE_HOURS = 8;

/**
 * Makes sure a Salesforce session exists before tests run.
 * - Saved session younger than 8 hours: reused.
 * - On your laptop (SSO + MFA): a browser window opens and you log in once; the session is saved.
 * - In CI: logs in with SF_USERNAME / SF_PASSWORD (an integration user without SSO).
 */
setup('salesforce session', async ({ page }) => {
  setup.setTimeout(6 * 60_000);
  const file = config.paths.authState;
  const fresh = fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < MAX_AGE_HOURS * 3600_000;
  if (fresh) return;
  if (process.env.CI && !(config.SF_USERNAME && config.SF_PASSWORD)) {
    throw new Error('CI needs SF_USERNAME and SF_PASSWORD secrets (SSO/MFA cannot be done unattended).');
  }
  if (!config.HEADED && !config.SF_PASSWORD) {
    throw new Error('Session expired. Run "npm run login" (or set HEADED=true) to log in with SSO.');
  }
  console.log('Please complete the Salesforce login (SSO/MFA) in the browser window...');
  await loginWithPassword(page, 5 * 60_000);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.context().storageState({ path: file });
});
