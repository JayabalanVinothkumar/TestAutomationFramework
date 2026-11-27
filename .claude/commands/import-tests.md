---
description: Import Zephyr test cases from an Excel/CSV export (or from Zephyr by key) into ./testcases
argument-hint: <path to .xlsx/.csv export>  |  <Zephyr keys, e.g. NIMOD-T12 NIMOD-T13>
---

Import test cases so they can be run with /run-test.

- If `$ARGUMENTS` ends with `.xlsx`, `.xls` or `.csv`, run: `npm run sync -- --file "$ARGUMENTS" --module cpq-nimod`
- Otherwise treat `$ARGUMENTS` as Zephyr keys and run: `npm run sync -- $ARGUMENTS` (needs ZEPHYR_API_TOKEN in .env).
- If the command fails because packages are missing, run `npm install` once and retry.

Then list what was imported: each test case key, its name and its number of steps, and tell me the command to run the first one,
for example `/run-test TC_01`.
