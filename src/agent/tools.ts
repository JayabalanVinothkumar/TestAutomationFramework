import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

type Tool = Anthropic.Beta.Messages.BetaTool;

const ref = { type: 'string', description: 'Element reference from the latest snapshot, e.g. "e12" or "f1e7".' };
const element = { type: 'string', description: 'Human-readable description of the element, e.g. "Save button".' };

/** Tools the AI can use. Each maps to one Playwright action in executor.ts. */
export const TOOLS: Tool[] = [
  {
    name: 'browser_click',
    description: 'Click an element.',
    input_schema: { type: 'object', properties: { ref, element }, required: ['ref', 'element'], additionalProperties: false },
  },
  {
    name: 'browser_fill',
    description:
      'Clear a text field and type a value. Use {{PLACEHOLDER}} syntax for credentials or environment values. Set submit=true to press Enter afterwards.',
    input_schema: {
      type: 'object',
      properties: { ref, element, value: { type: 'string' }, submit: { type: 'boolean' } },
      required: ['ref', 'element', 'value'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_select',
    description:
      'Choose an option in a native <select> drop-down. For Lightning picklists/comboboxes, click the field and then click the option instead.',
    input_schema: {
      type: 'object',
      properties: { ref, element, option: { type: 'string', description: 'Visible option label.' } },
      required: ['ref', 'element', 'option'],
      additionalProperties: false,
    },
  },
  {
    name: 'browser_press_key',
    description: 'Press a keyboard key, e.g. "Enter", "Tab", "Escape", "ArrowDown".',
    input_schema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'], additionalProperties: false },
  },
  {
    name: 'browser_navigate',
    description: 'Open a URL. A path starting with "/" is opened on the Salesforce org.',
    input_schema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'], additionalProperties: false },
  },
  {
    name: 'browser_switch_window',
    description: 'Switch to another open window or pop-up (see "Open windows" in the page state). New pop-ups become active automatically.',
    input_schema: { type: 'object', properties: { index: { type: 'integer' } }, required: ['index'], additionalProperties: false },
  },
  {
    name: 'browser_wait',
    description: 'Wait a number of seconds (max 30) for slow pages, e.g. after a price calculation.',
    input_schema: { type: 'object', properties: { seconds: { type: 'number' } }, required: ['seconds'], additionalProperties: false },
  },
  {
    name: 'browser_snapshot',
    description:
      'Get a fresh snapshot of the page. Pass "contains" to show only elements whose line contains that text (useful on large pages).',
    input_schema: { type: 'object', properties: { contains: { type: 'string' } }, additionalProperties: false },
  },
  {
    name: 'browser_screenshot',
    description: 'Look at the page as an image, when the snapshot is not enough (layout, colours, icons).',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'read_text',
    description:
      'Read the text or value of an element. Set save_as to remember it as {{NAME}} for later steps (e.g. the quote number).',
    input_schema: {
      type: 'object',
      properties: { ref, element, save_as: { type: 'string', description: 'UPPER_SNAKE_CASE variable name.' } },
      required: ['ref', 'element'],
      additionalProperties: false,
    },
  },
  {
    name: 'verify_text',
    description:
      'Check an expected result. Without ref, checks the whole page text. Use this for every expected result in the step so the check is recorded.',
    input_schema: {
      type: 'object',
      properties: {
        ref,
        element,
        expected: { type: 'string' },
        match: { type: 'string', enum: ['contains', 'equals', 'regex', 'not_contains'] },
      },
      required: ['element', 'expected', 'match'],
      additionalProperties: false,
    },
  },
  {
    name: 'complete_step',
    description:
      'Finish the current test step. status=passed only when every expected result was verified. failed = the application did not behave as expected (a defect). blocked = the step could not be executed (missing data, access, unclear instruction).',
    input_schema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['passed', 'failed', 'blocked'] },
        actual_result: { type: 'string', description: 'What actually happened, in one or two sentences for the test report.' },
      },
      required: ['status', 'actual_result'],
      additionalProperties: false,
    },
  },
];

/** Runtime validation of tool inputs (the AI's output is untrusted until checked). */
export const toolInput = {
  browser_click: z.object({ ref: z.string(), element: z.string() }),
  browser_fill: z.object({ ref: z.string(), element: z.string(), value: z.string(), submit: z.boolean().optional() }),
  browser_select: z.object({ ref: z.string(), element: z.string(), option: z.string() }),
  browser_press_key: z.object({ key: z.string() }),
  browser_navigate: z.object({ url: z.string() }),
  browser_switch_window: z.object({ index: z.number().int().min(0) }),
  browser_wait: z.object({ seconds: z.number().min(0).max(30) }),
  browser_snapshot: z.object({ contains: z.string().optional() }),
  browser_screenshot: z.object({}),
  read_text: z.object({ ref: z.string(), element: z.string(), save_as: z.string().optional() }),
  verify_text: z.object({
    ref: z.string().optional(),
    element: z.string(),
    expected: z.string(),
    match: z.enum(['contains', 'equals', 'regex', 'not_contains']),
  }),
  complete_step: z.object({ status: z.enum(['passed', 'failed', 'blocked']), actual_result: z.string() }),
} as const;

export type ToolName = keyof typeof toolInput;
export type ToolArgs<N extends ToolName> = z.infer<(typeof toolInput)[N]>;
