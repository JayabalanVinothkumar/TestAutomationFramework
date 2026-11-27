import type Anthropic from '@anthropic-ai/sdk';
import { createAiClient, type AiClient } from './aiClient';
import { config } from '../config';
import type { StepOutcome, StepStatus, TestCase, TestStep } from '../model';
import type { AppModule } from '../modules/types';
import { Executor, type RecordedAction } from './executor';
import { stepPrompt, systemPrompt } from './prompts';
import { TOOLS, toolInput, type ToolName } from './tools';

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

// Models that support automatic server-side fallback when a request is declined.
const FALLBACK_MODELS = /^claude-(opus-5|sonnet-5-5|fable-5)/;

export interface AiStepResult {
  status: StepStatus;
  actualResult: string;
  actions: RecordedAction[];
  log: string[];
  usage: { input: number; output: number; cacheRead: number };
}

/** Uses Claude to execute one natural-language test step in the browser. */
export class StepAgent {
  private ai: AiClient;

  constructor(private readonly mod: AppModule) {
    this.ai = createAiClient();
  }

  async run(tc: TestCase, step: TestStep, previous: StepOutcome[], exec: Executor, note?: string): Promise<AiStepResult> {
    const log: string[] = [];
    const actions: RecordedAction[] = [];
    const usage = { input: 0, output: 0, cacheRead: 0 };
    let verificationFailures = 0;

    const messages: BetaMessageParam[] = [
      {
        role: 'user',
        content: stepPrompt(tc, step, previous, await exec.pageState(), exec.vars.names(), note),
      },
    ];

    for (let turn = 0; turn < config.AI_MAX_TURNS_PER_STEP; turn++) {
      const firstParty = this.ai.firstParty;
      const useFallback = firstParty && FALLBACK_MODELS.test(this.ai.model);
      const response = await this.ai.create({
        model: this.ai.model,
        max_tokens: 16000,
        system: systemPrompt(this.mod),
        tools: TOOLS,
        messages,
        output_config: { effort: config.AI_EFFORT },
        cache_control: { type: 'ephemeral' },
        // Drop old page snapshots from the context so long steps stay fast and cheap.
        ...(firstParty
          ? {
              context_management: {
                edits: [{ type: 'clear_tool_uses_20250919' as const, keep: { type: 'tool_uses' as const, value: 3 }, exclude_tools: ['complete_step'] }],
              },
            }
          : {}),
        // If the model declines a request, the API retries it on a fallback model automatically.
        ...(useFallback ? { fallbacks: 'default' as const } : {}),
        betas: [
          ...(firstParty ? ['context-management-2025-06-27'] : []),
          ...(useFallback ? ['server-side-fallback-2026-07-01'] : []),
        ],
      });

      usage.input += response.usage.input_tokens;
      usage.output += response.usage.output_tokens;
      usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;

      if (response.stop_reason === 'refusal') {
        return { status: 'blocked', actualResult: 'The AI declined to perform this step.', actions, log, usage };
      }
      if (response.stop_reason === 'max_tokens') {
        log.push('AI response was cut off (max_tokens); retrying.');
      }

      messages.push({ role: 'assistant', content: response.content as BetaContentBlockParam[] });

      for (const b of response.content) if (b.type === 'text' && b.text.trim()) log.push(`AI: ${b.text.trim()}`);

      const toolUses = response.content.filter((b) => b.type === 'tool_use');
      if (toolUses.length === 0) {
        messages.push({ role: 'user', content: 'Continue the step with the tools, and finish with complete_step.' });
        continue;
      }

      const results: BetaToolResultBlockParam[] = [];
      let finished: { status: StepStatus; actualResult: string } | undefined;

      for (const tu of toolUses) {
        if (tu.type !== 'tool_use') continue;
        const name = tu.name as ToolName;
        const schema = toolInput[name];
        const parsed = schema?.safeParse(tu.input);
        if (!schema || !parsed?.success) {
          results.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `Invalid input for ${tu.name}: ${parsed?.error?.message ?? 'unknown tool'}` });
          continue;
        }
        const args = parsed.data as Record<string, any>;
        log.push(`> ${name} ${JSON.stringify(args)}`);

        if (name === 'complete_step') {
          finished = { status: args.status, actualResult: args.actual_result };
          results.push({ type: 'tool_result', tool_use_id: tu.id, content: 'Recorded.' });
          continue;
        }
        try {
          const r = await exec.run(name, args);
          // Failed checks are not recorded, so a replay only repeats what worked.
          if (r.recorded && !r.verificationFailed) actions.push(r.recorded);
          if (r.verificationFailed) verificationFailures++;
          log.push(`  ${r.text.split('\n')[0]}`);
          results.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            content: r.image
              ? [{ type: 'text', text: r.text }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: r.image } }]
              : r.text,
          });
        } catch (e) {
          const msg = (e as Error).message.split('\n')[0];
          log.push(`  ERROR: ${msg}`);
          results.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            is_error: true,
            content: `${msg}\n\n${await exec.pageState().catch(() => '')}`,
          });
        }
      }
      messages.push({ role: 'user', content: results });

      if (finished) {
        // Guard against an optimistic "passed" when a check actually failed.
        if (finished.status === 'passed' && verificationFailures > 0 && !hasLaterPassingCheck(log)) {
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
function hasLaterPassingCheck(log: string[]): boolean {
  const checks = log.filter((l) => l.includes('VERIFIED'));
  return checks.length > 0 && !checks[checks.length - 1].includes('NOT VERIFIED');
}
