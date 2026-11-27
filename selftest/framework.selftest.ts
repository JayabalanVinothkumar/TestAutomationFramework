import path from 'node:path';
import { expect, test } from '@playwright/test';
import { Executor, RunVariables, type RecordedAction } from '../src/agent/executor';
import { refForTarget, targetForRef } from '../src/agent/snapshot';
import { readTestCasesFromFile } from '../src/sources/fileSource';
import { Recordings } from '../src/agent/recordings';
import { runTestCase } from '../src/runner';
import type { TestCase } from '../src/model';
import fs from 'node:fs';

const mockUrl = 'file://' + path.join(__dirname, 'mock-cpq.html');

test('reads a Zephyr CSV export into test cases with steps', async () => {
  const cases = await readTestCasesFromFile(path.join(__dirname, '..', 'samples', 'zephyr-export-example.csv'));
  expect(cases).toHaveLength(1);
  expect(cases[0].key).toBe('NIMOD-T1');
  expect(cases[0].labels).toEqual(['NIMOD', 'smoke']);
  expect(cases[0].steps).toHaveLength(6);
  expect(cases[0].steps[3]).toMatchObject({ description: 'Add the product', testData: 'Product code: NIM-1000' });
});

test('reads an Excel export without keys, merging rows that share a step number', async () => {
  const cases = await readTestCasesFromFile(path.join(__dirname, '..', 'samples', 'zephyr-export-example.xlsx'));
  expect(cases.map((c) => c.key)).toEqual(['TC_01', 'TC_02']);
  expect(cases[0].steps).toHaveLength(3);
  expect(cases[0].steps[2].description).toBe('Validate that the parties below are listed\nE: Sold-To Party\nE: Payer');
  expect(cases[0].steps[2].expectedResult).toBe('Parties are listed\nE: Sold-To Party\nE: Payer');
  expect(cases[1].steps).toHaveLength(1);
});

test('refs from the snapshot reach inside iframes and survive a page reload as stable targets', async ({ page }) => {
  await page.goto(mockUrl);
  const exec = new Executor(page, new RunVariables());
  await exec.run('browser_click', { ref: refOf(await exec.snapshot(), 'button', 'Edit Lines'), element: 'Edit Lines' });
  const snap = await exec.snapshot();
  const ref = refOf(snap, 'textbox', 'Product code');
  expect(ref).toMatch(/^f\d+e\d+$/); // inside the iframe
  const target = targetForRef(snap, ref)!;
  expect(target).toEqual({ role: 'textbox', name: 'Product code', nth: 0 });
  await page.reload();
  await exec.run('browser_click', { ref: refOf(await exec.snapshot(), 'button', 'Edit Lines'), element: 'Edit Lines' });
  expect(refForTarget(await exec.snapshot(), target)).toBeTruthy();
});

test('replays a recorded CPQ flow, including iframe fields, placeholders and checks', async ({ page }) => {
  process.env.TD_PRODUCT = 'NIM-1000';
  await page.goto(mockUrl);
  const exec = new Executor(page, new RunVariables());
  const recording: RecordedAction[] = [
    { tool: 'browser_click', target: { role: 'button', name: 'Edit Lines', nth: 0 }, args: { element: 'Edit Lines' } },
    { tool: 'browser_fill', target: { role: 'textbox', name: 'Product code', nth: 0 }, args: { element: 'code', value: '{{TD_PRODUCT}}' } },
    { tool: 'browser_fill', target: { role: 'textbox', name: 'Quantity', nth: 0 }, args: { element: 'qty', value: '5' } },
    { tool: 'browser_click', target: { role: 'button', name: 'Calculate', nth: 0 }, args: { element: 'Calculate' } },
    { tool: 'read_text', target: { role: 'status', name: 'Net Total', nth: 0 }, args: { element: 'Net Total', save_as: 'NET_TOTAL' } },
    { tool: 'verify_text', target: { role: 'status', name: 'Net Total', nth: 0 }, args: { element: 'Net Total', expected: '1250.00', match: 'equals' } },
    { tool: 'browser_click', target: { role: 'button', name: 'Save', nth: 0 }, args: { element: 'Save' } },
    { tool: 'verify_text', args: { element: 'page', expected: 'was saved', match: 'contains' } },
  ];
  for (const a of recording) {
    const r = await exec.replay(a);
    expect(r.verificationFailed ?? false, r.text).toBe(false);
  }
  expect(exec.vars.resolve('{{NET_TOTAL}}')).toBe('1250.00');
});

test('a changed application makes replay fail loudly (so the AI can take over)', async ({ page }) => {
  await page.goto(mockUrl);
  const exec = new Executor(page, new RunVariables());
  await expect(
    exec.replay({ tool: 'browser_click', target: { role: 'button', name: 'Submit for Approval', nth: 0 }, args: { element: 'x' } }),
  ).rejects.toThrow(/could not find/);
});

test('follows a pop-up configurator window (Camos) and returns when it closes', async ({ page }) => {
  await page.goto(mockUrl);
  const exec = new Executor(page, new RunVariables());
  const r = await exec.run('browser_click', { ref: refOf(await exec.snapshot(), 'button', 'Configure'), element: 'Configure' });
  expect(r.text).toContain('Mock Camos Configurator');
  expect(r.text).toContain('Open windows');
  await exec.run('browser_select', { ref: refOf(await exec.snapshot(), 'combobox', 'Product family'), element: 'family', option: 'S5000' });
  await exec.run('browser_click', { ref: refOf(await exec.snapshot(), 'button', 'Finalize'), element: 'Finalize' });
  const v = await exec.run('verify_text', { ref: refOf(await exec.snapshot(), 'status', 'Configuration status'), element: 'status', expected: 'consistent', match: 'contains' });
  expect(v.verificationFailed).toBe(false);
  await exec.run('browser_click', { ref: refOf(await exec.snapshot(), 'button', 'Close'), element: 'Close' });
  await expect.poll(() => exec.page.title()).toBe('Mock CPQ Quote');
});

test('runs a whole test case from recordings without calling the AI', async ({ page }, testInfo) => {
  const tc: TestCase = {
    key: 'SELFTEST-1',
    name: 'Mock quote',
    source: 'manual',
    module: 'cpq-nimod',
    steps: [
      { index: 1, description: 'Open the Quote Line Editor', expectedResult: 'QLE is shown' },
      { index: 2, description: 'Add product NIM-1000 with quantity 2 and calculate', expectedResult: 'Net total 500.00' },
    ],
  };
  const rec = new Recordings(tc.key);
  rec.save(tc.steps[0], [{ tool: 'browser_click', target: { role: 'button', name: 'Edit Lines', nth: 0 }, args: {} }]);
  rec.save(tc.steps[1], [
    { tool: 'browser_fill', target: { role: 'textbox', name: 'Product code', nth: 0 }, args: { value: 'NIM-1000' } },
    { tool: 'browser_fill', target: { role: 'textbox', name: 'Quantity', nth: 0 }, args: { value: '2' } },
    { tool: 'browser_click', target: { role: 'button', name: 'Calculate', nth: 0 }, args: {} },
    { tool: 'verify_text', target: { role: 'status', name: 'Net Total', nth: 0 }, args: { expected: '500.00', match: 'equals' } },
  ]);
  try {
    await page.goto(mockUrl);
    await runTestCase(page, tc, testInfo);
    expect(testInfo.attachments.map((a) => a.name)).toContain('step-2-log');
  } finally {
    fs.rmSync(path.join(process.cwd(), 'recordings', 'SELFTEST-1.json'), { force: true });
  }
});

function refOf(snapshot: string, role: string, name: string): string {
  const ref = refForTarget(snapshot, { role, name, nth: 0 });
  if (!ref) throw new Error(`${role} "${name}" not in snapshot:\n${snapshot}`);
  return ref;
}
