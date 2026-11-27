import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => (v ?? '').toLowerCase() === 'true');

const schema = z.object({
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_PROVIDER: z.string().default('anthropic'),
  // Empty = the provider's default model (see src/agent/llm/index.ts)
  AI_MODEL: z.string().optional(),
  AI_BASE_URL: z.string().optional(),
  AI_API_KEY: z.string().optional(),
  AI_API_KEY_HEADER: z.string().optional(),
  AI_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
  AI_MAX_TURNS_PER_STEP: z.coerce.number().default(25),
  RUN_MODE: z.enum(['auto', 'ai', 'replay']).default('auto'),
  HEADED: bool,
  BROWSER_CHANNEL: z.string().optional(),
  DEFAULT_MODULE: z.string().default('cpq-nimod'),
  SF_BASE_URL: z.string().optional(),
  SF_LOGIN_URL: z.string().default('https://test.salesforce.com'),
  SF_USERNAME: z.string().optional(),
  SF_PASSWORD: z.string().optional(),
  ZEPHYR_BASE_URL: z.string().default('https://api.zephyrscale.smartbear.com/v2'),
  ZEPHYR_API_TOKEN: z.string().optional(),
  ZEPHYR_PROJECT_KEY: z.string().optional(),
  ZEPHYR_FOLDER_ID: z.string().optional(),
  ZEPHYR_LABEL: z.string().optional(),
  ZEPHYR_PUBLISH_RESULTS: bool,
  ZEPHYR_TEST_CYCLE_KEY: z.string().optional(),
  TESTCASE_FILTER: z.string().optional(),
  // Run only part of a test case, e.g. "1-10" or "11-" (useful for long end-to-end cases)
  STEPS: z.string().optional(),
});

const parsed = schema.parse(
  Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== '')),
);

export const config = {
  ...parsed,
  paths: {
    root: process.cwd(),
    testcases: path.join(process.cwd(), 'testcases'),
    recordings: path.join(process.cwd(), 'recordings'),
    authState: path.join(process.cwd(), '.auth', 'salesforce.json'),
  },
};

/**
 * Replace {{NAME}} placeholders with values from the environment.
 * The AI only ever sees the placeholder, so passwords never leave this machine.
 */
export function resolvePlaceholders(text: string): string {
  return text.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (match, name: string) => {
    const value = process.env[name];
    return value === undefined ? match : value;
  });
}

/** Names of variables the AI may reference as {{NAME}} (values are never shown to it). */
export function availablePlaceholders(): string[] {
  return Object.keys(process.env)
    .filter((k) => /^(SF_|TD_)/.test(k) && process.env[k])
    .sort();
}
