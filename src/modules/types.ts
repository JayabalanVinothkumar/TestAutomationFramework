import type { Page } from '@playwright/test';
import type { TestCase } from '../model';

/**
 * A module is a "knowledge pack" for one business area (CPQ NIMOD, Opportunity Management, Orders, ...).
 * Adding a new area = add a folder under src/modules with a knowledge.md and an index.ts, then register it.
 */
export interface AppModule {
  /** Short id, used in test case labels, e.g. "cpq-nimod". */
  id: string;
  title: string;
  /** Business and UI knowledge given to the AI (field names, flows, gotchas). */
  knowledge: string;
  /** Returns true when a test case belongs to this module (e.g. by label or key prefix). */
  matches(tc: TestCase): boolean;
  /** Optional: put the browser in a known starting state before the first step. */
  beforeTest?(page: Page, tc: TestCase): Promise<void>;
}
