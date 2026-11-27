import type { Page } from '@playwright/test';

const MAX_SNAPSHOT_CHARS = 60_000;

/**
 * Accessibility snapshot of the whole page, including iframes (the CPQ Quote Line Editor) and
 * shadow DOM (Lightning components). Each element gets a [ref=...] the AI uses to act on it.
 */
export async function takeSnapshot(page: Page, contains?: string | null): Promise<string> {
  let snap = await page.ariaSnapshot({ mode: 'ai', timeout: 15_000 }).catch(async () => {
    await page.waitForTimeout(1000);
    return page.ariaSnapshot({ mode: 'ai', timeout: 15_000 });
  });
  if (contains) {
    const needle = contains.toLowerCase();
    const lines = snap.split('\n');
    const keep = new Set<number>();
    lines.forEach((l, i) => {
      if (l.toLowerCase().includes(needle)) for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) keep.add(j);
    });
    snap = keep.size
      ? [...keep].sort((a, b) => a - b).map((i) => lines[i]).join('\n')
      : `(no element contains "${contains}")`;
  }
  if (snap.length > MAX_SNAPSHOT_CHARS) {
    snap =
      snap.slice(0, MAX_SNAPSHOT_CHARS) +
      `\n... [snapshot truncated at ${MAX_SNAPSHOT_CHARS} characters; use browser_snapshot with "contains" to search]`;
  }
  return snap;
}

export interface ElementTarget {
  role: string;
  name: string;
  /** 0-based position among elements with the same role and name. */
  nth: number;
}

const LINE_RE = /^\s*- ([\w-]+)(?: "((?:[^"\\]|\\.)*)")?[^\n]*?\[ref=([\w]+)\]/;

/** Turns a temporary ref (e12) into a stable description (button "Save", 1st) for replay. */
export function targetForRef(snapshot: string, ref: string): ElementTarget | undefined {
  const counts = new Map<string, number>();
  for (const line of snapshot.split('\n')) {
    const m = LINE_RE.exec(line);
    if (!m) continue;
    const [, role, name = ''] = m;
    const k = `${role}|${name}`;
    const nth = counts.get(k) ?? 0;
    counts.set(k, nth + 1);
    if (m[3] === ref) return { role, name, nth };
  }
  return undefined;
}

/** Finds the current ref for a stable target in a fresh snapshot. */
export function refForTarget(snapshot: string, target: ElementTarget): string | undefined {
  let seen = 0;
  for (const line of snapshot.split('\n')) {
    const m = LINE_RE.exec(line);
    if (!m) continue;
    if (m[1] === target.role && (m[2] ?? '') === target.name) {
      if (seen === target.nth) return m[3];
      seen++;
    }
  }
  return undefined;
}
