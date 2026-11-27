import { config } from '../src/config';
import { readTestCasesFromFile } from '../src/sources/fileSource';
import { saveTestCase } from '../src/sources/store';
import { ZephyrScaleClient } from '../src/sources/zephyrScale';
import type { TestCase } from '../src/model';

/**
 * Pulls test cases into ./testcases as JSON.
 *   npm run sync                         -> all cases of ZEPHYR_PROJECT_KEY (filtered by ZEPHYR_FOLDER_ID / ZEPHYR_LABEL)
 *   npm run sync -- NIMOD-T12 NIMOD-T13  -> only these keys
 *   npm run sync -- --file exports/nimod.xlsx   -> from a Zephyr CSV/Excel export, no API token needed
 *   add --module cpq-nimod to tag the cases with a module
 */
async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const file = opt('file');
  const mod = opt('module');
  let cases: TestCase[];

  if (file) {
    cases = await readTestCasesFromFile(file);
  } else {
    const zephyr = new ZephyrScaleClient();
    const keys = args.length
      ? args
      : await zephyr.listTestCases({
          projectKey: config.ZEPHYR_PROJECT_KEY ?? fail('ZEPHYR_PROJECT_KEY is not set'),
          folderId: config.ZEPHYR_FOLDER_ID,
          label: config.ZEPHYR_LABEL,
        });
    cases = [];
    for (const key of keys) {
      process.stdout.write(`Fetching ${key}... `);
      cases.push(await zephyr.getTestCase(key));
      console.log('ok');
    }
  }

  for (const tc of cases) {
    if (mod) tc.module = mod;
    const out = saveTestCase(tc);
    console.log(`${tc.key}: ${tc.steps.length} steps -> ${out}`);
  }
  console.log(`\n${cases.length} test case(s) ready. Run them with "npm test".`);
}

function fail(msg: string): never {
  throw new Error(msg);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
