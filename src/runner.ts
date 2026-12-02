import { test, type Page, type TestInfo } from '@playwright/test';
import { config } from './config';
import type { StepOutcome, TestCase } from './model';
import { moduleFor } from './modules';
import { Executor, RunVariables } from './agent/executor';
import { Recordings } from './agent/recordings';
import { StepAgent } from './agent/stepAgent';
import { publishToZephyr } from './reporting/zephyr';

/**
 * Executes one Zephyr test case: each Zephyr step becomes a Playwright step in the report,
 * with a screenshot and the AI's actions attached.
 */
export async function runTestCase(page: Page, tc: TestCase, testInfo: TestInfo): Promise<void> {
  const mod = moduleFor(tc);
  const exec = new Executor(page, new RunVariables());
  const recordings = new Recordings(tc.key);
  let agent: StepAgent | undefined;
  const outcomes: StepOutcome[] = [];
  const started = Date.now();
  const tokens = { input: 0, output: 0, cacheRead: 0 };

  testInfo.annotations.push({ type: 'module', description: mod.title });
  if (tc.objective) testInfo.annotations.push({ type: 'objective', description: tc.objective });

  try {
    if (mod.beforeTest) await mod.beforeTest(page, tc);

    const [from, to] = stepRange(config.STEPS, tc.steps.length);
    if (from > 1 || to < tc.steps.length) testInfo.annotations.push({ type: 'steps', description: `${from}-${to}` });

    for (const step of tc.steps.filter((s) => s.index >= from && s.index <= to)) {
      const outcome = await test.step(`Step ${step.index}: ${step.description}`, async () => {
        const t0 = Date.now();
        const log: string[] = [];
        let note: string | undefined;

        // 1) Replay a recording when we have one (no AI cost).
        const recorded = config.RUN_MODE === 'ai' ? undefined : recordings.get(step);
        if (recorded) {
          try {
            for (const action of recorded) {
              log.push(`replay ${action.tool} ${action.target ? `${action.target.role} "${action.target.name}"` : ''}`);
              const r = await exec.replay(action);
              if (r.verificationFailed) throw new Error(r.text);
            }
            return done('passed', 'Replayed recorded actions; all checks matched.', 'replay');
          } catch (e) {
            const msg = (e as Error).message.split('\n')[0];
            log.push(`replay stopped: ${msg}`);
            if (config.RUN_MODE === 'replay') return done('failed', msg, 'replay');
            note = `A recorded run of this step was replayed but stopped with: "${msg}". Some actions may already be done; continue from the current page state.`;
          }
        } else if (config.RUN_MODE === 'replay') {
          return done('blocked', 'No recording for this step (RUN_MODE=replay).', 'replay');
        }

        // 2) Let the AI execute the step.
        let ai;
        try {
          agent ??= new StepAgent(mod);
          ai = await agent.run(tc, step, outcomes, exec, note);
        } catch (e) {
          // AI unavailable (overloaded, quota, wrong key): report it clearly instead of crashing the run.
          const msg = (e as Error).message.split('\n')[0].slice(0, 300);
          log.push(`AI error: ${(e as Error).message}`);
          return done('blocked', `AI service problem, the step was not executed: ${msg}`, 'ai');
        }
        log.push(...ai.log);
        tokens.input += ai.usage.input;
        tokens.output += ai.usage.output;
        tokens.cacheRead += ai.usage.cacheRead;
        if (ai.status === 'passed' && ai.actions.length) recordings.save(step, ai.actions);
        return done(ai.status, ai.actualResult, 'ai');

        async function done(status: StepOutcome['status'], actualResult: string, mode: StepOutcome['mode']) {
          await testInfo.attach(`step-${step.index}-screenshot`, {
            body: await page.screenshot({ fullPage: false }).catch(() => Buffer.alloc(0)),
            contentType: 'image/png',
          });
          await testInfo.attach(`step-${step.index}-log`, {
            body: [`Mode: ${mode}`, `Status: ${status}`, `Actual result: ${actualResult}`, '', ...log].join('\n'),
            contentType: 'text/plain',
          });
          return { step, status, actualResult, mode, durationMs: Date.now() - t0 } satisfies StepOutcome;
        }
      });
      outcomes.push(outcome);
      if (outcome.status !== 'passed') {
        throw new Error(`Step ${step.index} ${outcome.status}: ${outcome.actualResult}`);
      }
    }
  } finally {
    if (tokens.input) {
      testInfo.annotations.push({
        type: 'ai-usage',
        description: `${tokens.input} input / ${tokens.output} output tokens (${tokens.cacheRead} from cache)`,
      });
    }
    if (config.ZEPHYR_PUBLISH_RESULTS) {
      await publishToZephyr(tc, outcomes, Date.now() - started).catch((e) =>
        testInfo.annotations.push({ type: 'zephyr-publish-error', description: String(e) }),
      );
    }
  }
}

/** "1-10" -> [1, 10]; "11-" -> [11, last]; "5" -> [5, 5]; empty -> all steps. */
function stepRange(spec: string | undefined, last: number): [number, number] {
  const m = /^\s*(\d*)\s*(-?)\s*(\d*)\s*$/.exec(spec ?? '');
  if (!spec || !m) return [1, last];
  const from = m[1] ? Number(m[1]) : 1;
  const to = m[3] ? Number(m[3]) : m[2] ? last : from;
  return [from, Math.min(to, last)];
}
