# Install and first run on your laptop

A step-by-step guide for a Windows company laptop (Mac notes at the end). No programming knowledge needed.
Plan about 30 to 45 minutes. Each step ends with a **check** so you know it worked.

> **Tip:** Commands go into **PowerShell** (Start menu → type "PowerShell" → open it). Copy a command,
> paste it with right-click, press Enter.

---

## Step 0: Do I need admin rights?

Usually not. Node.js, Git, Claude Code and Ollama can all be installed for your user only. If an installer
asks for an admin password, try your company's **Software Center / Company Portal** first, or ask IT for:
*Node.js 22 LTS, Git for Windows, Google Chrome* (and optionally *Ollama*).

## Step 1: Install Node.js (runs the framework)

1. Go to <https://nodejs.org> and download **Node.js 22 LTS** (Windows Installer, .msi).
2. Run it and keep all defaults.
   - No admin rights? Download the **Windows Binary (.zip)** instead, unzip it to `C:\Users\<you>\nodejs`, then
     Start menu → "Edit environment variables for your account" → `Path` → New → `C:\Users\<you>\nodejs`.
3. **Close and reopen PowerShell**, then check:
   ```powershell
   node -v
   npm -v
   ```
   You should see something like `v22.x.x` and `10.x.x`.

## Step 2: Install Git (downloads the project from GitHub)

1. Download from <https://git-scm.com/download/win> and run it with the default options.
2. Reopen PowerShell and check: `git --version`.

## Step 3: Browser

Google Chrome is used by default. If your company only allows **Edge**, that works too: you will set
`BROWSER_CHANNEL=msedge` in Step 6 (and change `chrome` to `msedge` in `.mcp.json` for Claude Code).

## Step 4: Get the project

```powershell
mkdir $HOME\Projects -Force
cd $HOME\Projects
git clone https://github.com/JayabalanVinothkumar/TestAutomationFramework.git
cd TestAutomationFramework
```
The first time, a GitHub sign-in window opens (the repository is private). Sign in with your GitHub account.
**Check:** `dir` shows files such as `README.md` and `package.json`.

## Step 5: Install the framework's components

```powershell
npm install
npx playwright install chromium
```
`npm install` downloads the building blocks (a few minutes). The second command downloads a test browser
used by the self-check. If it is blocked by your network, skip it: your normal Chrome/Edge is used for real runs.

**Check (no Salesforce needed):**
```powershell
npm run selftest
```
You should see `9 passed`. This proves the framework works on your laptop against a mock CPQ page and a
mock Camos pop-up.

## Step 6: Create your settings file

```powershell
copy .env.example .env
notepad .env
```
The Salesforce Q sandbox is already filled in. Keep this file private: it is never uploaded to GitHub.
Next, choose your AI in Step 7 and put its settings in this file.

## Step 7: Choose your AI

You can use **any** of these. Change two or three lines in `.env`, no code changes. Different business
areas can even use different providers (see "Per module" below).

| Option | Cost | Data leaves your laptop? | Quality on long CPQ flows | Settings in `.env` |
|---|---|---|---|---|
| **A. Claude Code** (your Claude subscription) | Included in subscription | Yes, to Anthropic | Best | Not needed: see Step 11 |
| **B. Google Gemini** free tier | Free (daily limits) | Yes, to Google; **free tier data may be used by Google to improve products** | Good | `AI_PROVIDER=gemini`, `AI_API_KEY=<key>` |
| **C. Ollama** (local model) | Free | **No**, stays on your laptop | Lower; slow without a graphics card | `AI_PROVIDER=ollama` |
| D. Claude API / Bedrock / Vertex / Azure Foundry | Pay per use | Yes, under the provider's terms | Best | `AI_PROVIDER=anthropic` (or `bedrock`, `vertex`, `foundry`) + key |
| E. OpenAI, Azure OpenAI, Mistral, Groq, OpenRouter | Pay per use (some free tiers) | Yes | Varies by model | `AI_PROVIDER=openai` (etc.) + `AI_MODEL` + `AI_API_KEY` |
| F. Your company's AI gateway or any OpenAI-compatible service | Per company agreement | Per company agreement | Varies | `AI_PROVIDER=openai-compatible`, `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` |

> **Before using a free tier with Salesforce data:** page content (record names, prices) is sent to the AI.
> Check with IT/InfoSec which providers are approved for company data. Ollama (C) keeps everything local.
> Use the Q sandbox with test data, never production.

### B. Google Gemini (free)
1. Open <https://aistudio.google.com/apikey>, sign in with a Google account, click **Create API key**, copy it.
2. In `.env`:
   ```
   AI_PROVIDER=gemini
   AI_API_KEY=<paste your key>
   ```
   Default model: `gemini-3.8-flash`. If Google renames models, put the current name in `AI_MODEL`.
   To see the models your key can use:
   ```powershell
   $k = "<your key>"; (Invoke-RestMethod -Uri "https://generativelanguage.googleapis.com/v1beta/models" -Headers @{"x-goog-api-key"=$k}).models.name
   ``` If you see "429 / quota", the free daily limit is used up:
   wait, or run fewer steps (`STEPS=1-10`).

### C. Ollama (free, local)
1. Download from <https://ollama.com/download> and install (no admin rights needed).
2. In PowerShell, download a model that can use tools and see images (about 6.6 GB):
   ```powershell
   ollama pull qwen3.5:9b
   ```
   Needs about 16 GB RAM. With 32 GB RAM, `mistral-small3.2:24b` is stronger but slower.
3. In `.env`:
   ```
   AI_PROVIDER=ollama
   AI_MODEL=qwen3.5:9b
   ```
4. **Check:** `ollama list` shows the model. Ollama runs in the background (system tray icon).

Honest note: small local models make more mistakes on long Salesforce flows and are slow on laptops without a
graphics card. They are good for trying things out and for data that must not leave the laptop.

### F. Company gateway / any OpenAI-compatible service
```
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://ai-gateway.yourcompany.com/v1
AI_MODEL=<model name your IT gives you>
AI_API_KEY=<key>
# only if your gateway uses another header than "Authorization: Bearer":
AI_API_KEY_HEADER=api-key
```
For Azure OpenAI use `AI_PROVIDER=azure-openai`, `AI_BASE_URL=https://<resource>.openai.azure.com/openai/v1`,
`AI_MODEL=<deployment name>`, `AI_API_KEY=<key>`.

### Per module (optional)
A business area can use its own AI. In `src/modules/<area>/index.ts` add for example
`ai: { provider: 'ollama', model: 'qwen3.5:9b' }`. Everything not set there comes from `.env`.

## Step 8: Log in to Salesforce (SSO + MFA)

```powershell
npm run login
```
A browser window opens on the Schindler sign-in page. Log in as usual, including MFA. When the Salesforce
home page appears, the window closes and you see `Saved Salesforce session`. It is reused for about 8 hours;
after that, the next run opens the sign-in window again.

## Step 9: Import your test cases

1. Create a folder `exports` in the project and put your Zephyr Excel export in it, e.g. `exports\nimod.xlsx`.
2. Run:
   ```powershell
   npm run sync -- --file exports\nimod.xlsx --module cpq-nimod
   ```
   **Check:** it lists `TC_01: 95 steps`, `TC_02: 87 steps`, `TC_03: 51 steps`.

   (Later, with a Zephyr API token in `.env`: `npm run sync -- NIMOD-T123` pulls cases straight from Zephyr.)

## Step 10: First run (scripted runner, options B to F)

Start small: the first 10 steps of TC_01.
```powershell
$env:STEPS="1-10"; npx playwright test -g "TC_01"; Remove-Item Env:STEPS
```
A browser opens and you can watch each step. Afterwards:
```powershell
npm run report
```
opens the report with a screenshot and a log (what the AI did and why) for every step.

Then continue with `$env:STEPS="11-30"` and so on. Steps that passed are recorded in `recordings\` and
replayed without AI next time.

## Step 11: First run with Claude Code (option A)

1. Install Claude Code (no admin rights needed), in PowerShell:
   ```powershell
   irm https://claude.ai/install.ps1 | iex
   ```
   Reopen PowerShell and check: `claude --version`. Full instructions: <https://claude.com/claude-code>.
2. In the project folder, run `claude` and sign in with your Claude account.
3. When asked, allow the project's **playwright** server. Type `/model` and choose Opus.
4. `/import-tests exports\nimod.xlsx`
5. `/run-test TC_01 to 10`. Chrome opens; the first time, log in with SSO + MFA in that window and type `done`.
6. Results: `results\TC_01.md` and screenshots in `results\evidence\`. Continue with `/run-test TC_01 from 11`.

---

## Troubleshooting

| Message / problem | Fix |
|---|---|
| `node` / `npm` / `git` is not recognized | Close and reopen PowerShell. Still failing: the install folder is not in your `Path` (see Step 1) |
| `npm.ps1 cannot be loaded because running scripts is disabled` | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `npm.cmd` instead of `npm` |
| `unable to get local issuer certificate` / `SELF_SIGNED_CERT_IN_CHAIN` | Your company inspects HTTPS traffic. Ask IT for the company root certificate (.pem), then `setx NODE_EXTRA_CA_CERTS C:\path\company-root.pem` and reopen PowerShell |
| `npm install` times out / `ECONNREFUSED` | Company proxy. `npm config set proxy http://proxy:port` and `npm config set https-proxy http://proxy:port` (ask IT for the address). Also set `setx HTTPS_PROXY http://proxy:port` for the AI calls |
| `npx playwright install` blocked | Skip it. Keep `BROWSER_CHANNEL=chrome` (or `msedge`) in `.env`; only `npm run selftest` needs it |
| Chrome not allowed / not installed | `BROWSER_CHANNEL=msedge` in `.env`; for Claude Code change `chrome` to `msedge` in `.mcp.json` |
| Login window keeps coming back | Delete the `.auth` folder and run `npm run login` again |
| `No AI access configured` / `needs ... API key` | Check `AI_PROVIDER` and `AI_API_KEY` in `.env` (no spaces or quotes around the key) |
| `HTTP 429` / quota | Free-tier limit reached. The framework already retries; otherwise wait or run fewer steps |
| `cannot reach http://localhost:11434` | Ollama is not running: start it from the Start menu, or run `ollama serve` |
| A local model "does not support tools" | Pick a model with tool support (e.g. `qwen3.5:9b`); see <https://ollama.com/search?c=tools> |
| A step fails but the app looks fine | Open the report, read the step log. Often the knowledge file needs a hint: add it to `src/modules/cpq-nimod/knowledge.md` |

## Mac notes

- Install Node 22 LTS and Git from the same websites (or with Homebrew: `brew install node@22 git`).
- Use **Terminal** instead of PowerShell. Replace `copy` with `cp`, `notepad .env` with `open -e .env`,
  and backslashes in paths with `/` (e.g. `exports/nimod.xlsx`).
- Step range: `STEPS=1-10 npx playwright test -g "TC_01"`.
- Claude Code: `curl -fsSL https://claude.ai/install.sh | bash`. Ollama: download the Mac app from ollama.com.
