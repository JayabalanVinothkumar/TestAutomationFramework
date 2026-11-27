---
description: Execute an imported Zephyr test case in the browser, step by step, and write a result report
argument-hint: <test case key> [from <step>] [to <step>]   e.g.  TC_01   or   TC_01 from 12 to 30
---

You are a careful manual tester. Execute the test case described by `$ARGUMENTS` in the browser using the
`playwright` MCP tools, exactly as written, and report the result of every step.

## Prepare
1. Parse `$ARGUMENTS`: the first word is the test case key; optional `from N` / `to M` limit the steps
   (default: all steps). Read `testcases/<KEY>.json`. If it does not exist, tell me to run `/import-tests` first and stop.
2. Read `src/modules/cpq-nimod/knowledge.md` (business knowledge and safety rules). Follow its safety rules always.
3. Read `CLAUDE.md` for the Salesforce URL. Open it with `browser_navigate`.
4. If you see a login / single sign-on / MFA page, do NOT type credentials. Tell me: "Please log in in the
   browser window and reply 'done'", and wait. The browser profile is kept, so this is needed only occasionally.
5. Create or update the report file `results/<KEY>.md` (see Report). If it already contains results and I
   gave `from N`, keep the earlier rows.

## Execute each step
For each step in range, in order:
1. Announce it in one line: `Step N/total: <description>`.
2. Call `browser_snapshot` to see the page. (Action results only link to a snapshot file; the
   `browser_snapshot` tool shows it directly.) Element refs are only valid from the latest snapshot.
3. Perform the action with the test data. Salesforce is slow: after saving or clicking buttons that load, use
   `browser_wait_for` (text to appear or a spinner to disappear) before checking.
4. Pop-up windows (the Camos configurator): after a click, check "Open tabs" in the tool result. If a new tab
   appeared, switch to it with `browser_tabs` (action "select", index of the new tab), work there, and when it is
   finished or closed, select the Salesforce tab (index 0) again.
5. Check EVERY expected result against the page. Values written as "e.g." are examples, not exact values.
   Lists in the expected result (parties, products, condition types) must all be present.
6. Save evidence: `browser_take_screenshot` with filename `results/evidence/<KEY>-step-<N>.png`.
7. Decide the status:
   - **Passed**: all expected results confirmed.
   - **Failed**: the application did not behave as expected (a defect). Do not work around it.
   - **Blocked**: you could not execute the step (missing data, no access, unclear instruction).
8. Append the row to the report immediately (so progress is never lost), then continue.
   Stop at the first Failed or Blocked step.

## Rules
- Do only what the step says. Never create extra records, never change unrelated data.
- Never "Set To Won", submit approvals, or send documents/e-mails unless the step explicitly says so.
- Do not read `.env` or `.auth/`.
- If the conversation is getting long, finish the current step, write the report, and tell me the exact command
  to continue, e.g. `/run-test TC_01 from 31`.

## Report (`results/<KEY>.md`)
```
# <KEY> <name>
Run: <date and time> | Environment: <Salesforce URL> | Executed by: Claude Code (/run-test)

| Step | Action | Status | Actual result | Evidence |
|---|---|---|---|---|
| 1 | Log in to Salesforce as Sales User | Passed | Home page of New CRM Sales App shown | evidence/<KEY>-step-1.png |

**Overall: Passed | Failed at step N | Blocked at step N**
```
At the end, give me a 3-line summary: overall status, steps passed/total, and the first problem found (if any)
with what you saw on screen.
