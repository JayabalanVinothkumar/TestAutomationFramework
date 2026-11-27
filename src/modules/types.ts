import type { Page } from '@playwright/test';
import type { TestCase } from '../model';
import type { AiSettings } from '../agent/llm/types';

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
  /**
   * Optional: use a different AI for this module, e.g. { provider: 'gemini', model: 'gemini-3.8-flash' }.
   * Anything not set here comes from .env.
   */
  ai?: Partial<AiSettings>;
  /** Optional: put the browser in a known starting state before the first step. */
  beforeTest?(page: Page, tc: TestCase): Promise<void>;
}
