import Anthropic from '@anthropic-ai/sdk';
import { AnthropicBedrockMantle } from '@anthropic-ai/bedrock-sdk';
import { AnthropicVertex } from '@anthropic-ai/vertex-sdk';
import AnthropicFoundry from '@anthropic-ai/foundry-sdk';
import type { AiSettings, ChatMessage, ChatModel, ToolDef, TurnResult } from './types';

type CreateFn = Anthropic['beta']['messages']['create'];
type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

// Models that support automatic server-side fallback when a request is declined.
const FALLBACK_MODELS = /^claude-(opus-5|sonnet-5-5|fable-5)/;

/**
 * Claude, from Anthropic directly or through Amazon Bedrock, Google Vertex AI or Microsoft Foundry.
 * Uses prompt caching and (on Anthropic's own API) context editing to keep cost down.
 */
export class ClaudeModel implements ChatModel {
  readonly label: string;
  private create: CreateFn;
  private model: string;
  private firstParty: boolean;

  constructor(private readonly s: AiSettings) {
    this.model = s.model;
    switch (s.provider) {
      case 'bedrock': {
        const c = new AnthropicBedrockMantle({ awsRegion: process.env.AWS_REGION });
        this.create = c.beta.messages.create.bind(c.beta.messages) as CreateFn;
        this.model = s.model.startsWith('anthropic.') ? s.model : `anthropic.${s.model}`;
        this.firstParty = false;
        break;
      }
      case 'vertex': {
        const c = new AnthropicVertex({ region: process.env.CLOUD_ML_REGION ?? 'global', projectId: process.env.ANTHROPIC_VERTEX_PROJECT_ID });
        this.create = c.beta.messages.create.bind(c.beta.messages) as unknown as CreateFn;
        this.firstParty = false;
        break;
      }
      case 'foundry': {
        const c = new AnthropicFoundry();
        this.create = c.beta.messages.create.bind(c.beta.messages) as CreateFn;
        this.firstParty = false;
        break;
      }
      default: {
        const apiKey = s.apiKey ?? process.env.ANTHROPIC_API_KEY;
        if (!apiKey && !process.env.ANTHROPIC_AUTH_TOKEN) {
          throw new Error('AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY (or AI_API_KEY) in .env.');
        }
        const c = new Anthropic(apiKey ? { apiKey, baseURL: s.baseUrl } : { baseURL: s.baseUrl });
        this.create = c.beta.messages.create.bind(c.beta.messages);
        this.firstParty = !s.baseUrl;
      }
    }
    this.label = `${s.provider}/${this.model}`;
  }

  async turn(system: string, messages: ChatMessage[], tools: ToolDef[]): Promise<TurnResult> {
    const useFallback = this.firstParty && FALLBACK_MODELS.test(this.model);
    const response = await this.create({
      model: this.model,
      max_tokens: 16000,
      system,
      tools,
      messages: messages.map(toClaude),
      output_config: { effort: this.s.effort },
      cache_control: { type: 'ephemeral' },
      // Drop old page snapshots from the context so long steps stay fast and cheap.
      ...(this.firstParty
        ? {
            context_management: {
              edits: [{ type: 'clear_tool_uses_20250919' as const, keep: { type: 'tool_uses' as const, value: 3 }, exclude_tools: ['complete_step'] }],
            },
          }
        : {}),
      // If the model declines a request, the API retries it on a fallback model automatically.
      ...(useFallback ? { fallbacks: 'default' as const } : {}),
      betas: [
        ...(this.firstParty ? ['context-management-2025-06-27'] : []),
        ...(useFallback ? ['server-side-fallback-2026-07-01'] : []),
      ],
    });

    const text = response.content
      .filter((b) => b.type === 'text')
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('\n')
      .trim();
    const toolCalls = response.content.flatMap((b) => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : []));
    return {
      text,
      toolCalls,
      stop:
        response.stop_reason === 'refusal'
          ? 'refusal'
          : response.stop_reason === 'max_tokens'
            ? 'max_tokens'
            : toolCalls.length
              ? 'tool_use'
              : 'end',
      raw: response.content,
      usage: {
        input: response.usage.input_tokens,
        output: response.usage.output_tokens,
        cacheRead: response.usage.cache_read_input_tokens ?? 0,
      },
    };
  }
}

function toClaude(m: ChatMessage): BetaMessageParam {
  switch (m.role) {
    case 'user':
      return { role: 'user', content: m.text };
    case 'assistant':
      // Send Claude's own content back unchanged (it may contain thinking blocks).
      return {
        role: 'assistant',
        content: (m.raw as BetaContentBlockParam[]) ?? [
          ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
          ...m.toolCalls.map((t) => ({ type: 'tool_use' as const, id: t.id, name: t.name, input: t.input })),
        ],
      };
    case 'tool':
      return {
        role: 'user',
        content: m.results.map(
          (r): BetaToolResultBlockParam => ({
            type: 'tool_result',
            tool_use_id: r.id,
            is_error: r.isError,
            content: r.image
              ? [{ type: 'text', text: r.text }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: r.image } }]
              : r.text,
          }),
        ),
      };
  }
}
