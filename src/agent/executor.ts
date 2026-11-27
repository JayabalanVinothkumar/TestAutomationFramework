import type { Locator, Page } from '@playwright/test';
import { config, resolvePlaceholders } from '../config';
import { waitForLightning } from '../salesforce/lightning';
import { refForTarget, takeSnapshot, targetForRef, type ElementTarget } from './snapshot';
import type { ToolName } from './tools';

/** One action as stored in recordings/<KEY>.json, using stable targets instead of temporary refs. */
export interface RecordedAction {
  tool: ToolName;
  target?: ElementTarget;
  args: Record<string, unknown>;
}

export interface ActionResult {
  text: string;
  image?: string; // base64 PNG
  recorded?: RecordedAction;
  /** verify_text that did not match. */
  verificationFailed?: boolean;
}

/** Variables captured during a test (read_text save_as), usable as {{NAME}} in later steps. */
export class RunVariables {
  private vars = new Map<string, string>();
  set(name: string, value: string) {
    this.vars.set(name.toUpperCase(), value);
  }
  resolve(text: string): string {
    const withVars = text.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (m, n: string) => this.vars.get(n) ?? m);
    return resolvePlaceholders(withVars);
  }
  names(): string[] {
    return [...this.vars.keys()];
  }
}

const REF_TOOLS = new Set<ToolName>(['browser_click', 'browser_fill', 'browser_select', 'read_text', 'verify_text']);

/** Executes AI-chosen and replayed actions against the browser. */
export class Executor {
  lastSnapshot = '';
  private pages: Page[];
  private active = 0;

  constructor(
    firstPage: Page,
    readonly vars: RunVariables,
  ) {
    this.pages = [firstPage];
    // Pop-up windows (e.g. the Camos configurator) become the active window automatically,
    // and when they close we fall back to the previous window.
    firstPage.context().on('page', (p) => {
      this.pages.push(p);
      this.active = this.pages.length - 1;
      p.on('close', () => {
        this.pages = this.pages.filter((x) => x !== p);
        this.active = Math.min(this.active, this.pages.length - 1);
      });
    });
  }

  /** The window the AI is currently working in. */
  get page(): Page {
    return this.pages[this.active] ?? this.pages[0];
  }

  private async windowList(): Promise<string> {
    if (this.pages.length < 2) return '';
    const rows = await Promise.all(
      this.pages.map(async (p, i) => `  [${i}] ${await p.title().catch(() => '')} - ${p.url()}${i === this.active ? '  (active)' : ''}`),
    );
    return `Open windows:\n${rows.join('\n')}\n`;
  }

  async snapshot(contains?: string | null): Promise<string> {
    const snap = await takeSnapshot(this.page, contains);
    if (!contains) this.lastSnapshot = snap;
    return snap;
  }

  async pageState(): Promise<string> {
    const snap = await this.snapshot();
    return `${await this.windowList()}Page title: ${await this.page.title().catch(() => '')}\nURL: ${this.page.url()}\n\nSnapshot:\n${snap}`;
  }

  /** Run a tool call from the AI. `args.ref` refers to the latest snapshot. */
  async run(tool: ToolName, args: Record<string, any>): Promise<ActionResult> {
    let target: ElementTarget | undefined;
    if (REF_TOOLS.has(tool) && args.ref) {
      target = targetForRef(this.lastSnapshot, args.ref);
    }
    const result = await this.perform(tool, args, args.ref ? this.page.locator(`aria-ref=${args.ref}`) : undefined);
    const { ref: _ref, ...rest } = args;
    const recordable = !['browser_snapshot', 'browser_screenshot', 'complete_step'].includes(tool);
    if (recordable && (!REF_TOOLS.has(tool) || !args.ref || target)) {
      result.recorded = { tool, target, args: rest };
    }
    return result;
  }

  /** Re-run a recorded action. Throws if the element can no longer be found. */
  async replay(action: RecordedAction): Promise<ActionResult> {
    let locator: Locator | undefined;
    if (action.target) {
      const deadline = Date.now() + 15_000;
      let ref: string | undefined;
      while (!ref && Date.now() < deadline) {
        ref = refForTarget(await this.snapshot(), action.target);
        if (!ref) await this.page.waitForTimeout(500);
      }
      if (!ref) {
        throw new Error(`Replay: could not find ${action.target.role} "${action.target.name}" (#${action.target.nth + 1})`);
      }
      locator = this.page.locator(`aria-ref=${ref}`);
    }
    return this.perform(action.tool, action.args as Record<string, any>, locator);
  }

  private async perform(tool: ToolName, args: Record<string, any>, el: Locator | undefined): Promise<ActionResult> {
    const page = this.page;
    const need = () => {
      if (!el) throw new Error(`${tool} needs an element ref`);
      return el;
    };
    switch (tool) {
      case 'browser_click':
        await need().click({ timeout: 15_000 });
        break;
      case 'browser_fill':
        await need().fill(this.vars.resolve(String(args.value)), { timeout: 15_000 });
        if (args.submit) await need().press('Enter');
        break;
      case 'browser_select':
        await need().selectOption({ label: String(args.option) }, { timeout: 15_000 });
        break;
      case 'browser_press_key':
        await page.keyboard.press(String(args.key));
        break;
      case 'browser_navigate': {
        const url = this.vars.resolve(String(args.url));
        await page.goto(url.startsWith('/') && config.SF_BASE_URL ? config.SF_BASE_URL + url : url);
        break;
      }
      case 'browser_switch_window': {
        const i = Number(args.index);
        if (!this.pages[i]) throw new Error(`There is no window ${i}`);
        this.active = i;
        await this.page.bringToFront();
        break;
      }
      case 'browser_wait':
        await page.waitForTimeout(Math.min(Number(args.seconds), 30) * 1000);
        break;
      case 'browser_snapshot':
        return { text: await this.snapshot(args.contains) };
      case 'browser_screenshot': {
        const buf = await page.screenshot({ type: 'png' });
        return { text: 'Screenshot attached.', image: buf.toString('base64') };
      }
      case 'read_text': {
        const value = await readValue(need());
        if (args.save_as) this.vars.set(String(args.save_as), value);
        return { text: `Text: ${JSON.stringify(value)}${args.save_as ? ` (saved as {{${String(args.save_as).toUpperCase()}}})` : ''}` };
      }
      case 'verify_text': {
        const actual = el ? await readValue(el) : await page.locator('body').innerText();
        const expected = this.vars.resolve(String(args.expected));
        const ok = matches(actual, expected, args.match);
        const shown = actual.length > 500 ? actual.slice(0, 500) + '...' : actual;
        return {
          text: ok
            ? `VERIFIED: ${args.element} ${args.match} "${expected}".`
            : `NOT VERIFIED: ${args.element} should ${args.match} "${expected}" but was: ${JSON.stringify(shown)}`,
          verificationFailed: !ok,
        };
      }
      case 'complete_step':
        return { text: 'Step completed.' };
    }
    const current = this.page; // may be a pop-up that just opened
    await current.waitForLoadState('domcontentloaded').catch(() => {});
    await waitForLightning(current);
    return { text: `Done.\n\n${await this.pageState()}` };
  }
}

async function readValue(el: Locator): Promise<string> {
  const tag = await el.evaluate((n) => (n as Element).tagName.toLowerCase()).catch(() => '');
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return (await el.inputValue()).trim();
  return (await el.innerText({ timeout: 10_000 })).trim();
}

function normalise(s: string) {
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

function matches(actual: string, expected: string, mode: string): boolean {
  switch (mode) {
    case 'equals':
      return normalise(actual) === normalise(expected);
    case 'regex':
      return new RegExp(expected, 'i').test(actual);
    case 'not_contains':
      return !normalise(actual).includes(normalise(expected));
    default:
      return normalise(actual).includes(normalise(expected));
  }
}
