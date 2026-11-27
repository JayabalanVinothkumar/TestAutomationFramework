import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import type { TestCase } from '../model';

/** Test cases are pulled once ("npm run sync") and stored as JSON, so runs are fast and reviewable. */
export function saveTestCase(tc: TestCase): string {
  fs.mkdirSync(config.paths.testcases, { recursive: true });
  const file = path.join(config.paths.testcases, `${tc.key}.json`);
  fs.writeFileSync(file, JSON.stringify(tc, null, 2) + '\n');
  return file;
}

export function loadTestCases(dir = config.paths.testcases): TestCase[] {
  if (!fs.existsSync(dir)) return [];
  const filter = config.TESTCASE_FILTER?.split(',').map((s) => s.trim()).filter(Boolean);
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.json'))
    .map((d) => JSON.parse(fs.readFileSync(path.join(dir, d.name), 'utf8')) as TestCase)
    .filter((tc) => !filter?.length || filter.includes(tc.key))
    .sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }));
}
