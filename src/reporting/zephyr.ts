import { config } from '../config';
import type { StepOutcome, TestCase } from '../model';
import { ZephyrScaleClient } from '../sources/zephyrScale';

const STATUS = { passed: 'Pass', failed: 'Fail', blocked: 'Blocked' } as const;

/** Sends the run result back to Zephyr Scale as a test execution (one result per step). */
export async function publishToZephyr(tc: TestCase, outcomes: StepOutcome[], durationMs: number) {
  if (tc.source !== 'zephyr-scale' && !config.ZEPHYR_PROJECT_KEY) return;
  if (!config.ZEPHYR_TEST_CYCLE_KEY) throw new Error('ZEPHYR_TEST_CYCLE_KEY is not set');
  const overall = outcomes.find((o) => o.status !== 'passed')?.status ?? (outcomes.length === tc.steps.length ? 'passed' : 'blocked');
  await new ZephyrScaleClient().publishExecution({
    projectKey: config.ZEPHYR_PROJECT_KEY ?? tc.key.split('-')[0],
    testCycleKey: config.ZEPHYR_TEST_CYCLE_KEY,
    testCaseKey: tc.key,
    status: STATUS[overall],
    comment: `Automated run (${outcomes.filter((o) => o.mode === 'ai').length} steps by AI, ${outcomes.filter((o) => o.mode === 'replay').length} replayed).`,
    executionTimeMs: durationMs,
    stepResults: tc.steps.map((s) => {
      const o = outcomes.find((x) => x.step.index === s.index);
      return o ? { status: STATUS[o.status], actualResult: o.actualResult } : { status: 'Not Executed', actualResult: '' };
    }),
  });
}
