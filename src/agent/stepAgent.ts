import { config } from '../config';
import type { StepOutcome, StepStatus, TestCase, TestStep } from '../model';
import type { AppModule } from '../modules/types';
import { Executor, type RecordedAction } from './executor';
import { createChatModel, type ChatMessage, type ChatModel, type ToolResult } from './llm';
import { stepPrompt, systemPrompt } from './prompts';
import { TOOLS, toolInput, type ToolName } from './tools';

export interface AiStepResult {
  status: StepStatus;
  actualResult: string;
  actions: RecordedAction[];
  log: string[];
  usage: { input: number; output: number; cacheRead: number };
}

/** Uses an AI model (any provider) to execute one natural-language test step in the browser. */
export class StepAgent {
  readonly model: ChatModel;

  constructor(
    private readonly mod: AppModule,
    model?: ChatModel,
  ) {
    this.model = model ?? createChatModel(mod.ai);
  }

  async run(tc: TestCase, step: TestStep, previous: StepOutcome[], exec: Executor, note?: string): Promise<AiStepResult> {
    const log: string[] = [`Model: ${this.model.label}`];
    const actions: RecordedAction[] = [];
    const usage = { input: 0, output: 0, cacheRead: 0 };
    let verificationFailures = 0;
    let nudges = 0;
    const system = systemPrompt(this.mod);

    const messages: ChatMessage[] = [
      { role: 'user', text: stepPrompt(tc, step, previous, await exec.pageState(), exec.vars.names(), note) },
    ];

    for (let turn = 0; turn < config.AI_MAX_TURNS_PER_STEP; turn++) {
      const r = await this.model.turn(system, messages, TOOLS);
      usage.input += r.usage.input;
      usage.output += r.usage.output;
      usage.cacheRead += r.usage.cacheRead;

      if (r.stop === 'refusal') {
        return { status: 'blocked', actualResult: 'The AI declined to perform this step.', actions, log, usage };
      }
      if (r.stop === 'max_tokens') log.push('AI response was cut off (max_tokens); continuing.');
      if (r.text) log.push(`AI: ${r.text}`);

      messages.push({ role: 'assistant', text: r.text, toolCalls: r.toolCalls, raw: r.raw });

      if (r.toolCalls.length === 0) {
        if (++nudges > 3) break;
        messages.push({ role: 'user', text: 'Continue the step using the tools, and finish with the complete_step tool.' });
        continue;
      }

      const results: ToolResult[] = [];
      let finished: { status: StepStatus; actualResult: string } | undefined;

      for (const tc of r.toolCalls) {
        const name = tc.name as ToolName;
        const schema = toolInput[name];
        const parsed = schema?.safeParse(tc.input);
        if (!schema || !parsed?.success) {
          results.push({
            id: tc.id,
            isError: true,
            text: `Invalid input for ${tc.name}: ${parsed?.error?.message ?? 'unknown tool'}. Check the tool's parameters and try again.`,
          });
          continue;
        }
        const args = parsed.data as Record<string, any>;
        log.push(`> ${name} ${JSON.stringify(args)}`);

        if (name === 'complete_step') {
          finished = { status: args.status, actualResult: args.actual_result };
          results.push({ id: tc.id, text: 'Recorded.' });
          continue;
        }
        try {
          const res = await exec.run(name, args);
          // Failed checks are not recorded, so a replay only repeats what worked.
          if (res.recorded && !res.verificationFailed) actions.push(res.recorded);
          if (res.verificationFailed) verificationFailures++;
          log.push(`  ${res.text.split('\n')[0]}`);
          results.push({ id: tc.id, text: res.text, image: res.image });
        } catch (e) {
          const msg = (e as Error).message.split('\n')[0];
          log.push(`  ERROR: ${msg}`);
          results.push({ id: tc.id, isError: true, text: `${msg}\n\n${await exec.pageState().catch(() => '')}` });
        }
      }
      messages.push({ role: 'tool', results });

      if (finished) {
        // Guard against an optimistic "passed" when a check actually failed.
        if (finished.status === 'passed' && verificationFailures > 0 && !lastCheckPassed(log)) {
          finished = { status: 'failed', actualResult: `${finished.actualResult} (a verification did not match)` };
        }
        return { ...finished, actions, log, usage };
      }
    }
    return {
      status: 'blocked',
      actualResult: `The step was not finished within ${config.AI_MAX_TURNS_PER_STEP} AI turns.`,
      actions,
      log,
      usage,
    };
  }
}

/** True when the last verification in the log succeeded (the AI re-checked after waiting). */
function lastCheckPassed(log: string[]): boolean {
  const checks = log.filter((l) => l.includes('VERIFIED'));
  return checks.length > 0 && !checks[checks.length - 1].includes('NOT VERIFIED');
}
