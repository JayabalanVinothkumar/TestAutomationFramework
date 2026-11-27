# Test Automation Framework: Zephyr → Salesforce CPQ

Runs your **Zephyr test cases** automatically in a real browser against **Salesforce** (first scope:
**CPQ NIMOD**, including the **Camos** configurator pop-up). You keep writing test cases in plain
English in Zephyr. The framework reads them and executes every step like a tester would.

```
 Zephyr Scale (API or Excel/CSV export)
        │  npm run sync
        ▼
 testcases/*.json ──► Runner (Playwright) ──► for each step:
                                   │   1. recording exists?  → replay it (fast, no AI cost)
                                   │   2. otherwise / app changed → Claude reads the step,
                                   │      looks at the page, clicks/types/checks, decides pass/fail
                                   │   3. successful AI run is saved as a recording
                                   ▼
                 HTML report (screenshot + log per step) ──► optional: results back to Zephyr
```

## Why this design

Full reasoning, alternatives and trade-offs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

| Need | How it is solved |
|---|---|
| Input is Zephyr steps in plain English | Claude (Anthropic's most capable models) interprets each step; no script writing |
| Salesforce Lightning, CPQ iframes, Camos pop-up | Playwright "AI snapshot" sees through shadow DOM and iframes; pop-up windows are followed automatically |
| Low running cost | Each passed step is recorded and replayed without AI next time; AI is only used again when the step text or the screen changes ("self-healing") |
| SSO + MFA | You log in once in a real browser window; the session is saved and reused |
| Expandable to other areas | Each business area is a **module** (a folder with a `knowledge.md` the AI reads). Add a folder, register it, done |
| Runs on your laptop now, scales later | Same code runs locally (headed, in your Chrome) and in GitHub Actions on a schedule |

## Set up on your laptop (one time, about 10 minutes)

1. Install **Node.js 22 LTS** from <https://nodejs.org> and **Git**.
2. Open a terminal and run:
   ```bash
   git clone https://github.com/JayabalanVinothkumar/TestAutomationFramework.git
   cd TestAutomationFramework
   npm run setup
   cp .env.example .env        # Windows: copy .env.example .env
   ```
3. Open `.env` in a text editor and fill in at least the **AI access** (see below) and, when you
   have it, `ZEPHYR_API_TOKEN` + `ZEPHYR_PROJECT_KEY`. The Salesforce Q sandbox is already filled in.
4. Log in to Salesforce once:
   ```bash
   npm run login
   ```
   A Chrome window opens on the Schindler single sign-on page. Complete SSO and MFA as usual. The
   session is saved in `.auth/` (never committed) and reused for about 8 hours. When it expires, the
   next run opens the login window again.

## Daily use

| What you want | Command |
|---|---|
| Pull test cases from Zephyr | `npm run sync` (all cases of the project/folder in `.env`) |
| Pull specific cases | `npm run sync -- NIMOD-T123 NIMOD-T124` |
| Use an Excel/CSV export instead of the API | `npm run sync -- --file exports/my-export.xlsx --module cpq-nimod` |
| Run everything | `npm test` |
| Run one case | `npx playwright test -g "TC_01"` |
| Force the AI to redo every step (after a big UI change) | set `RUN_MODE=ai` in `.env`, then `npm test` |
| Open the report (screenshots, step logs, video on failure) | `npm run report` |
| Check the framework itself works (no Salesforce needed) | `npm run selftest` |

The Excel reader understands your current format (`Sl No`, `Name`, `Step No`, `Test Script (Step-by-Step) - Step / Test Data / Expected Result`):
rows with the same Step No are merged into one step, so notes and lists stay with their step.

## AI access: options

The framework needs Claude to execute steps it has not recorded yet. Choose one in `.env` with `AI_PROVIDER`:

| Option | What you need | Notes |
|---|---|---|
| `anthropic` (simplest) | An API key from <https://console.anthropic.com> | Pay per use. Ask IT/procurement if a company account exists |
| `bedrock` | Company AWS account with Claude enabled in Amazon Bedrock | Often already approved in large companies |
| `vertex` | Company Google Cloud project with Claude enabled | |
| `foundry` | Company Azure AI Foundry with Claude deployed | |
| No key at all | Claude Code on your laptop with your Claude subscription | See "Running with Claude Code" below. Good to start; the scripted runner is better for large regression runs |

**Model:** `AI_MODEL=claude-opus-5-5` (Anthropic's current default, best quality). `AI_EFFORT=medium`
is a good balance; use `high` for complex validation steps.

**Cost, roughly (estimate, not yet measured on your org):** an AI step needs a few model calls, each
with a snapshot of the Salesforce page. With Opus that is about **USD 0.30 to 1 per step**, so the
first run of a 95-step end-to-end case is in the order of **USD 30 to 90**. Re-runs replay the
recordings and cost close to nothing unless a step or screen changed. For about half the cost you can
set `AI_MODEL=claude-sonnet-5-5`. The report shows token usage per test case, so we can measure real
numbers after the first runs.

## Running with Claude Code (no API key)

Uses your Claude subscription. Claude drives a Chrome window on your laptop that you can watch.

**One time**
1. Install Node.js 22 LTS (<https://nodejs.org>), Git, Google Chrome and Claude Code
   (<https://claude.com/claude-code>). In a terminal: `claude --version` should print a version.
2. `git clone https://github.com/JayabalanVinothkumar/TestAutomationFramework.git`, then `cd TestAutomationFramework`.
3. Copy your Zephyr Excel export into the folder, e.g. as `exports/nimod.xlsx`.

**Each session**
1. In the folder, start `claude`. The first time, accept the project's **playwright** browser server when asked.
   Type `/model` and pick the most capable model (Opus) for best results.
2. `/import-tests exports/nimod.xlsx` lists the imported test cases (TC_01, TC_02, ...).
3. `/run-test TC_01` opens Chrome on the Q sandbox. The first time, log in with SSO + MFA in that window and reply
   `done`. The login is remembered in `.auth/mcp-profile`.
4. Watch it work. The report is written step by step to `results/TC_01.md`, screenshots to `results/evidence/`.
5. Long cases (TC_01 has 95 steps) can be run in parts: `/run-test TC_01 to 30`, then `/run-test TC_01 from 31`.

If your company uses Edge instead of Chrome, change `"chrome"` to `"msedge"` in `.mcp.json`.

## Results back to Zephyr

Set `ZEPHYR_PUBLISH_RESULTS=true` and `ZEPHYR_TEST_CYCLE_KEY=NIMOD-R12` (your test cycle) in `.env`.
Each run creates a test execution with a Pass/Fail/Blocked status and the actual result for every step.

## Teaching the AI about your business (no coding)

Edit `src/modules/cpq-nimod/knowledge.md`. It describes NIMOD, the quote flow, the Camos pop-up,
pricing condition types and safety rules (for example: never "Set To Won" in production). Better
knowledge means fewer AI mistakes and lower cost. Lines marked `TODO` are where your input helps most.

## Adding a new area (e.g. Opportunity Management, Orders, Service)

1. Copy `src/modules/cpq-nimod` to `src/modules/<new-area>`.
2. Edit its `knowledge.md` and the `matches()` rule in `index.ts` (e.g. by Zephyr label or key prefix).
3. Add it to the list in `src/modules/index.ts`.

## Running in GitHub (later)

`.github/workflows/run-tests.yml` runs the suite on demand (Actions tab → "Run Zephyr test cases") or on
a schedule. Add these in GitHub → Settings → Secrets and variables → Actions:

- Secrets: `ANTHROPIC_API_KEY`, `ZEPHYR_API_TOKEN`, `SF_USERNAME`, `SF_PASSWORD`
- Variables: `SF_BASE_URL`, `SF_LOGIN_URL`, `ZEPHYR_PROJECT_KEY`, optional `ZEPHYR_FOLDER_ID`, `ZEPHYR_LABEL`, `ZEPHYR_TEST_CYCLE_KEY`

SSO with MFA cannot be done unattended, so CI needs a Salesforce integration user that can log in
with username and password (ask your Salesforce admin). Locally you keep using SSO.

## Project layout

```
src/
  agent/         Claude step executor, browser tools, recordings (replay), AI provider selection
  sources/       Zephyr Scale API client, Excel/CSV export reader
  salesforce/    Login and Lightning "wait until loaded" helpers
  modules/       Business knowledge packs (cpq-nimod first)
  reporting/     Publish results to Zephyr
  runner.ts      Executes one test case step by step
tests/           Playwright entry points (login setup + one test per Zephyr case)
testcases/       Pulled test cases (JSON)
recordings/      Recorded actions per step (commit these: they make re-runs fast and free)
scripts/         login and sync commands
selftest/        Offline checks of the framework against a mock CPQ page and Camos pop-up
```

## Security

- `.env` and `.auth/` are git-ignored. Never commit passwords, tokens or session files.
- The AI never sees passwords: steps use placeholders like `{{SF_PASSWORD}}`, filled in locally.
- Page content (snapshots, screenshots) is sent to the chosen AI provider while the AI executes a
  step. Use a test sandbox (Q) with test data, not production.
