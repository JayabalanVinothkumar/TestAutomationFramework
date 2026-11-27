# Test Automation Framework (Zephyr -> Salesforce CPQ)

Purpose: execute Zephyr test cases for Salesforce CPQ (NIMOD: New Installation & Modernization, with the
Camos configurator pop-up) in a real browser and report results per step.

- Salesforce (Q sandbox): https://schindler-eu--qual.sandbox.lightning.force.com  (SSO + MFA, the user logs in by hand)
- Test cases: `testcases/<KEY>.json` (created by `/import-tests` or `npm run sync`)
- Business knowledge and safety rules: `src/modules/cpq-nimod/knowledge.md`
- Results: `results/<KEY>.md`, screenshots in `results/evidence/`

Two ways to run:
1. Interactive, no API key: Claude Code with the `playwright` MCP server and the `/run-test` command.
2. Scripted regression runs: `npm test` (Playwright + Claude API, see README).

Never read `.env` or `.auth/`. Never type passwords; ask the user to log in.
