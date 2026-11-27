import type { Page } from '@playwright/test';
import { config } from '../config';

/** Username/password login on the standard Salesforce login page. Returns when Lightning has loaded. */
export async function loginWithPassword(page: Page, waitForUserMs = 0): Promise<void> {
  await page.goto(config.SF_LOGIN_URL);
  if (config.SF_USERNAME) await page.locator('#username').fill(config.SF_USERNAME);
  if (config.SF_PASSWORD) {
    await page.locator('#password').fill(config.SF_PASSWORD);
    await page.locator('#Login').click();
  }
  // With SSO or MFA the user finishes the login by hand in the open browser window.
  await page.waitForURL(/lightning\.force\.com|\/lightning\//, { timeout: Math.max(waitForUserMs, 60_000) });
}
