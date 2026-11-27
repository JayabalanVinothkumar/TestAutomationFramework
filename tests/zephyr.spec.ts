import { test } from '@playwright/test';
import { loadTestCases } from '../src/sources/store';
import { runTestCase } from '../src/runner';

/**
 * One Playwright test per Zephyr test case found in ./testcases (fill it with "npm run sync").
 * Filter with TESTCASE_FILTER=NIMOD-T12,NIMOD-T13 or Playwright's --grep.
 */
const cases = loadTestCases();

test.describe('Zephyr test cases', () => {
  if (cases.length === 0) {
    test('no test cases found', () => {
      test.skip(true, 'No test cases in ./testcases. Run "npm run sync" first.');
    });
  }
  for (const tc of cases) {
    const tags = (tc.labels ?? []).map((l) => `@${l.replace(/\s+/g, '-')}`);
    test(`${tc.key} ${tc.name}`, { tag: tags }, async ({ page }, testInfo) => {
      await runTestCase(page, tc, testInfo);
    });
  }
});
