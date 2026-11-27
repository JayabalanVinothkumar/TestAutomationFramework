# Architecture and reasoning

This document explains **why** the framework is built the way it is: what each choice gives you, the
alternatives that were considered, and the trade-offs. It is written for business and CPQ stakeholders as
well as developers.

## 1. The goal and what it demands

> Input: Zephyr test cases written in plain English. Output: those steps executed automatically in a
> browser against Salesforce CPQ (NIMOD first), runnable on a laptop, expandable and scalable later.

That goal sets five hard requirements, and every choice below traces back to one of them:

| # | Requirement | Why it is hard |
|---|---|---|
| R1 | Execute **natural-language** steps without someone writing a script per test case | Classic automation needs a developer to translate every step into code |
| R2 | Work on **Salesforce Lightning + CPQ + Camos** | Shadow DOM, iframes (Quote Line Editor), pop-up windows, slow spinners, frequent UI releases |
| R3 | Respect **SSO + MFA** | A robot cannot answer an MFA prompt |
| R4 | Keep **running cost** and **maintenance** low | AI on every step of every run is expensive; scripts break with each Salesforce release |
| R5 | **Expand** to other areas and **scale** to CI and many test cases | A laptop-only tool or a NIMOD-only design would have to be rebuilt |

## 2. The big picture

```
            ┌──────────── Zephyr Scale ────────────┐
            │  API (token)      or   Excel/CSV export│
            └──────────────┬───────────────────────┘
                           │  sync / import (one place, source-neutral JSON)
                           ▼
                    testcases/<KEY>.json
                           │
          ┌────────────────┴─────────────────┐
          ▼                                  ▼
  Mode A: Claude Code (/run-test)    Mode B: Scripted runner (npm test)
  your Claude subscription,          Playwright Test + Claude API,
  interactive, no API key            unattended, CI-ready
          │                                  │
          └──────────► real browser ◄────────┘
                (Chrome, your SSO session)
                           │
                           ▼
         Report per step (status, actual result, screenshot)
                 ──► optional: results back to Zephyr
```

Both modes share the same test case format, the same business knowledge (`knowledge.md`) and the same
safety rules. You can start with Mode A today and move to Mode B when there is an API key, without
re-doing any work.

## 3. Key decisions

### 3.1 Playwright as the browser engine
**Why:** Playwright is the current industry standard for browser automation (Microsoft, open source).
It is the only mainstream engine that does all of the following out of the box, which Salesforce needs (R2):
- sees through **shadow DOM** (Lightning components) and into **iframes** (CPQ Quote Line Editor);
- follows **pop-up windows** (Camos);
- produces an **AI-friendly page snapshot** with element references, which is what lets Claude act on the page;
- built-in **reporting**: screenshots, video and a step-by-step trace on failure;
- runs your installed **Chrome or Edge**, headed (you watch) or headless (CI).

| Alternative | Why not |
|---|---|
| Selenium / WebdriverIO | Older; weaker shadow-DOM/iframe handling; no AI snapshot; more flaky waits on Lightning |
| Cypress | Poor support for multiple windows (Camos pop-up) and cross-domain SSO redirects |
| Provar / Copado Robotic Testing / Tricentis Tosca | Salesforce-specific commercial tools: strong, but licence cost, vendor lock-in, and they still need test cases re-modelled in their own format rather than read from Zephyr |
| Pure "computer use" (AI clicks on screenshots) | Works, but slower, more expensive and less precise than acting on the page structure; kept as a fallback (the AI can take a screenshot when the structure is not enough) |

### 3.2 TypeScript
**Why:** Playwright is written in TypeScript and its newest features land there first; the Anthropic SDK
has first-class TypeScript support; Salesforce LWC developers already know JavaScript; and the compiler
catches mistakes before a test run. One language for the whole framework keeps it simple to maintain.
**Trade-off:** Python would be equally capable. TypeScript was chosen for the best Playwright fit.

### 3.3 AI executes the steps, recordings keep it cheap (R1, R4)
This is the core idea.

1. **First run of a step:** Claude receives the step (action, test data, expected result), the business
   knowledge for the module and a snapshot of the page. It acts through a small, fixed set of tools
   (click, fill, select, switch window, read, verify, complete step). It must **verify every expected
   result** before it may mark the step passed.
2. **The successful actions are recorded** (`recordings/<KEY>.json`) as stable descriptions such as
   *button "Save", first one*, not fragile screen positions or CSS paths.
3. **Next runs replay** the recording without AI: fast and almost free.
4. **Self-healing:** if a replay fails (Salesforce release moved a button, or the Zephyr step text changed),
   the AI takes over from the current screen, re-does the step and saves a new recording.

**Why this beats the alternatives:**

| Approach | Authoring effort | Run cost | Maintenance after UI change |
|---|---|---|---|
| Hand-written scripts (classic) | High (developer per test case) | Low | High (scripts break) |
| AI on every step, every run | None | High | Low |
| **AI first run + record/replay (chosen)** | **None** | **Low after first run** | **Low (AI repairs automatically)** |

**Guard rails:** the AI only gets the tools listed above; it may not "pass" a step whose check failed
(the code downgrades it); it is instructed not to work around defects; passwords are never shown to it
(placeholders such as `{{SF_PASSWORD}}` are filled in locally); safety rules in `knowledge.md` forbid
actions like "Set To Won" unless a step explicitly says so.

**Model choice:** Claude Opus (Anthropic's most capable widely available model) is the default because
reading ambiguous business test steps and judging expected results is where model quality pays off. The
model and the "effort" level are a one-line setting, so cost can be tuned per run.

### 3.4 Zephyr integration through one neutral format
All sources are converted into one simple JSON shape per test case (`testcases/<KEY>.json`).
- **Zephyr Scale API**: pulls cases, steps and "call to test" steps; can write results back as test
  executions (Pass / Fail / Blocked per step) into a test cycle.
- **Excel/CSV export**: works today without an API token; understands your format, including rows that
  share a *Step No* (notes, lists of parties or condition types are merged into that step).

**Why:** the runners never depend on where a test case came from. Adding Zephyr Squad, Xray or a
spreadsheet from another team means adding one reader, nothing else. The JSON files are also readable and
reviewable in Git, so you can see exactly what was executed.

### 3.5 Modules: one folder per business area (R5)
`src/modules/cpq-nimod/` holds a `knowledge.md` (plain-English briefing for the AI: what NIMOD is, the
quote flow, Camos, pricing condition types, safety rules) and a small rule saying which test cases belong
to it.

**Why:** business knowledge is what makes the AI accurate and cheap, and it is owned by business people,
not developers. Keeping it in Markdown means you can improve it without code. Adding Opportunity
Management, Orders or Service later = copy the folder, edit the text, register it.

### 3.6 Login: you log in, the session is reused (R3)
SSO with MFA cannot and should not be automated. So:
- **Laptop:** a real browser window opens, you complete SSO + MFA once, and the session (Mode B:
  `.auth/salesforce.json`; Mode A: browser profile `.auth/mcp-profile`) is reused until it expires.
- **CI (later):** a dedicated Salesforce integration user without MFA, with credentials stored as
  GitHub secrets.

**Why:** no passwords or MFA secrets in code, files or AI prompts; complies with company SSO policy.
`.env` and `.auth/` are git-ignored and Claude Code is configured not to read them.

### 3.7 AI provider is pluggable (any vendor)
The step agent talks to a small provider-neutral interface. Two adapters sit behind it:
- **Claude** (native SDK, directly or via Amazon Bedrock, Google Vertex AI, Microsoft Foundry), which
  adds prompt caching, context editing and automatic fallback;
- **OpenAI-compatible** (plain HTTPS, no vendor SDK), which covers Google Gemini, Ollama and LM Studio
  (local, free), OpenAI, Azure OpenAI, Mistral, Groq, OpenRouter and any company AI gateway.

The provider is one setting (`AI_PROVIDER`, plus `AI_MODEL`, `AI_BASE_URL`, `AI_API_KEY`) and can be
overridden per module. Plus Mode A (Claude Code), which needs no key at all.

**Why:** your IT may approve some vendors and not others, free options are useful to start, and large
companies often already have a cloud contract with approved data-processing terms. This avoids lock-in.
**Trade-off:** quality differs a lot between models on long CPQ flows; the default stays Claude Opus,
and the record/replay design means a weaker model only matters on first runs and after UI changes.
**Alternative considered:** a multi-provider library (e.g. Vercel AI SDK or LangChain). Not chosen
because the OpenAI chat format already covers almost every provider, and one small adapter with no extra
dependency is easier to maintain.

### 3.8 Hosting in your GitHub
**Why:** version history of test knowledge, recordings and code; reuse across colleagues by cloning;
GitHub Actions gives free-to-start CI (a workflow is already included) with secrets management.

## 4. How it scales

| Dimension | Today | Next step | Later |
|---|---|---|---|
| Where it runs | Your laptop, headed Chrome | GitHub Actions on demand (workflow included) | Nightly schedule; company runners inside the network if Salesforce is IP-restricted |
| Who runs it | You via Claude Code | Any colleague who clones the repo | Release pipeline before each Salesforce deployment |
| How many cases | One at a time, in step ranges | Full NIMOD suite via `npm test` | Parallel workers (Playwright `workers` setting) once test data is isolated per case |
| Business areas | CPQ NIMOD | Add modules (copy a folder) | Shared modules across divisions/countries |
| Cost | Your Claude subscription | API usage mostly on first runs, near zero on replays | Measured per case in the report; tune model/effort per suite |
| Results | Markdown report + screenshots | Playwright HTML report | Written back to Zephyr test cycles automatically |

**Why parallel runs are off by default:** CPQ test cases share Salesforce records (the same smoke-test
opportunities). Running them at the same time would make them interfere. Parallelism becomes safe once
each case creates or uses its own data.

## 5. Known limitations and risks

| Topic | Risk | Mitigation |
|---|---|---|
| Not yet run on the real Q org | Unknown Camos or Lightning quirks | First runs in small step ranges; improve `knowledge.md` from what the AI struggles with |
| Camos specifics | The configurator may be canvas-heavy | AI can switch to screenshots; add Camos screens to the knowledge file |
| AI judgement | A wrong pass/fail decision | Every expected result must be verified explicitly; screenshots per step for review; humans review failures |
| Data sent to the AI | Page content from the sandbox goes to the AI provider | Use the Q sandbox with test data, never production; choose a provider under existing company terms |
| Long test cases (95 steps) | Interactive session context fills up | Run in step ranges; report is saved after every step |
| Session expiry | Runs stop at the login page | The run asks you to log in again; CI uses an integration user |
| Cost estimates | Not measured yet | The scripted runner reports token usage per test case |

## 6. Map of the code

| Folder / file | Responsibility |
|---|---|
| `src/sources/` | Read test cases: Zephyr Scale API, Excel/CSV export, JSON store |
| `src/agent/` | The AI step executor, its browser tools, page snapshots, recordings and replay |
| `src/agent/llm/` | Provider-neutral AI interface: Claude adapter and OpenAI-compatible adapter (Gemini, Ollama, OpenAI, Azure, ...) |
| `src/salesforce/` | Login and "wait until Lightning has finished loading" |
| `src/modules/` | Business knowledge packs (`cpq-nimod` first) |
| `src/runner.ts` | Runs one test case step by step, attaches screenshots and logs |
| `src/reporting/` | Write results back to Zephyr |
| `tests/` | Playwright entry points: login setup and one test per Zephyr case |
| `.claude/`, `.mcp.json`, `CLAUDE.md` | Mode A: Claude Code commands, browser server, permissions and safety rules |
| `selftest/` | Offline checks against a mock CPQ page and a mock Camos pop-up (run on every push) |
| `.github/workflows/` | Self-test on every push; on-demand / scheduled test runs |
