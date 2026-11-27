import type { Page } from '@playwright/test';

const BUSY_SELECTORS = [
  '.slds-spinner_container:not(.slds-hide)',
  'lightning-spinner',
  '.sb-spinner', // CPQ Quote Line Editor
  '.blockUI',
];

/**
 * Waits until Salesforce Lightning (and CPQ iframes) have stopped loading.
 * Never throws: worst case it gives up after the timeout and lets the next action try.
 */
export async function waitForLightning(page: Page, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs }).catch(() => {});
  while (Date.now() < deadline) {
    let busy = false;
    for (const frame of page.frames()) {
      for (const sel of BUSY_SELECTORS) {
        const visible = await frame
          .locator(sel)
          .first()
          .isVisible()
          .catch(() => false);
        if (visible) {
          busy = true;
          break;
        }
      }
      if (busy) break;
    }
    if (!busy) return;
    await page.waitForTimeout(300);
  }
}
