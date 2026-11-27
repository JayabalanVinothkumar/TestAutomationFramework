import { config } from '../config';
import type { TestCase, TestStep } from '../model';
import { htmlToText } from './text';

/**
 * Zephyr Scale Cloud REST API v2 client.
 * Docs: https://support.smartbear.com/zephyr-scale-cloud/api-docs/
 */
export class ZephyrScaleClient {
  constructor(
    private readonly token = config.ZEPHYR_API_TOKEN,
    private readonly baseUrl = config.ZEPHYR_BASE_URL,
  ) {
    if (!token) throw new Error('ZEPHYR_API_TOKEN is not set in .env');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`Zephyr ${init.method ?? 'GET'} ${path} failed: ${res.status} ${await res.text()}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async listTestCases(opts: { projectKey: string; folderId?: string; label?: string }): Promise<string[]> {
    const keys: string[] = [];
    let startAt = 0;
    for (;;) {
      const q = new URLSearchParams({ projectKey: opts.projectKey, maxResults: '100', startAt: String(startAt) });
      if (opts.folderId) q.set('folderId', opts.folderId);
      const page = await this.request<{ values: Array<{ key: string; labels?: string[] }>; isLast: boolean }>(
        `/testcases?${q}`,
      );
      for (const tc of page.values) {
        if (!opts.label || tc.labels?.includes(opts.label)) keys.push(tc.key);
      }
      if (page.isLast || page.values.length === 0) break;
      startAt += page.values.length;
    }
    return keys;
  }

  async getTestCase(key: string, depth = 0): Promise<TestCase> {
    const tc = await this.request<{
      key: string;
      name: string;
      objective?: string;
      precondition?: string;
      labels?: string[];
      folder?: { id: number };
    }>(`/testcases/${key}`);
    const steps = await this.getSteps(key, depth);
    return {
      key: tc.key,
      name: tc.name,
      objective: htmlToText(tc.objective),
      precondition: htmlToText(tc.precondition),
      labels: tc.labels ?? [],
      folder: tc.folder ? String(tc.folder.id) : undefined,
      source: 'zephyr-scale',
      steps,
    };
  }

  /** Reads the step-by-step script. "Call to test" steps are expanded inline. */
  private async getSteps(key: string, depth: number): Promise<TestStep[]> {
    const res = await this.request<{
      values: Array<{
        inline?: { description?: string; testData?: string; expectedResult?: string } | null;
        testCase?: { testCaseKey: string } | null;
      }>;
    }>(`/testcases/${key}/teststeps?maxResults=200`);

    const steps: TestStep[] = [];
    for (const s of res.values) {
      if (s.inline) {
        steps.push({
          index: steps.length + 1,
          description: htmlToText(s.inline.description),
          testData: htmlToText(s.inline.testData) || undefined,
          expectedResult: htmlToText(s.inline.expectedResult) || undefined,
        });
      } else if (s.testCase && depth < 3) {
        const called = await this.getTestCase(s.testCase.testCaseKey, depth + 1);
        for (const cs of called.steps) steps.push({ ...cs, index: steps.length + 1 });
      }
    }
    return steps;
  }

  /** Writes a run result back to Zephyr as a test execution in the given cycle. */
  async publishExecution(input: {
    projectKey: string;
    testCycleKey: string;
    testCaseKey: string;
    status: 'Pass' | 'Fail' | 'Blocked';
    comment: string;
    stepResults: Array<{ status: 'Pass' | 'Fail' | 'Blocked' | 'Not Executed'; actualResult: string }>;
    executionTimeMs?: number;
  }): Promise<void> {
    await this.request('/testexecutions', {
      method: 'POST',
      body: JSON.stringify({
        projectKey: input.projectKey,
        testCycleKey: input.testCycleKey,
        testCaseKey: input.testCaseKey,
        statusName: input.status,
        comment: input.comment,
        executionTime: input.executionTimeMs,
        testScriptResults: input.stepResults.map((r) => ({ statusName: r.status, actualResult: r.actualResult })),
      }),
    });
  }
}
