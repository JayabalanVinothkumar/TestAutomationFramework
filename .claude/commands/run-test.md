---
description: Execute a Zephyr test case from ./testcases in the browser, step by step, and write a result file.
argument-hint: <test case key, e.g. TC_01>
---

Run the test case `$ARGUMENTS` from `testcases/$ARGUMENTS.json` in the browser using the Playwright MCP tools.
This mode uses your Claude subscription instead of an API key.

1. Read `testcases/$ARGUMENTS.json` and `src/modules/cpq-nimod/knowledge.md` (business knowledge; follow its safety rules).
2. Read `.env` only for `SF_BASE_URL`. Open it. If Salesforce shows a login page, ask me to log in (SSO/MFA) in the
   browser window and wait until I say done. The browser profile is kept in `.auth/mcp-profile`, so this is rare.
3. For each step in order:
   - Do exactly what the step's description says, using the test data.
   - Check every expected result against the page. Treat "e.g." values as examples.
   - Decide: passed, failed (application did not behave as expected; do not work around it) or blocked
     (cannot execute). Take a screenshot as evidence.
   - Stop at the first failed or blocked step.
4. Write `results/$ARGUMENTS-<date>.md` with a table: step, status, actual result. Then give me a short summary.
