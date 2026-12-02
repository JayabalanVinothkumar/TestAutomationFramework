import { config } from '../../config';
import { ClaudeModel } from './anthropic';
import { GeminiModel } from './gemini';
import { OpenAICompatibleModel } from './openaiCompatible';
import type { AiSettings, ChatModel } from './types';

export type { ChatModel, ChatMessage, ToolDef, ToolCall, ToolResult, TurnResult } from './types';

/**
 * Ready-made settings for common providers. Anything else that speaks the OpenAI chat format works with
 * AI_PROVIDER=openai-compatible plus AI_BASE_URL, AI_MODEL and (if needed) AI_API_KEY.
 * Model names change often: check the provider's model list if a default stops working.
 */
export const PRESETS: Record<string, { baseUrl?: string; model?: string; keyEnv?: string; keyHeader?: string; free?: string }> = {
  // Claude (native API, best quality)
  anthropic: { model: 'claude-opus-5-5', keyEnv: 'ANTHROPIC_API_KEY' },
  bedrock: { model: 'claude-opus-5-5' },
  vertex: { model: 'claude-opus-5-5' },
  foundry: { model: 'claude-opus-5-5' },
  // OpenAI-compatible
  // Google Gemini, native API (free tier available)
  gemini: { model: 'gemini-3.8-flash', keyEnv: 'GEMINI_API_KEY', free: 'free tier with daily limits' },
  // Google Gemini through its OpenAI-style endpoint (alternative)
  'gemini-openai': { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', keyEnv: 'GEMINI_API_KEY' },
  ollama: { baseUrl: 'http://localhost:11434/v1', model: 'qwen3.5:9b', free: 'free, runs on your laptop' },
  lmstudio: { baseUrl: 'http://localhost:1234/v1', free: 'free, runs on your laptop' },
  openai: { baseUrl: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY' },
  'azure-openai': { keyEnv: 'AZURE_OPENAI_API_KEY', keyHeader: 'api-key' },
  mistral: { baseUrl: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY', free: 'free tier with rate limits' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY', free: 'some free models' },
  'openai-compatible': {},
};

const CLAUDE_PROVIDERS = new Set(['anthropic', 'bedrock', 'vertex', 'foundry']);

/** Settings from .env, optionally overridden (per module). */
export function resolveAiSettings(override: Partial<AiSettings> = {}): AiSettings {
  const provider = (override.provider ?? config.AI_PROVIDER).toLowerCase();
  const preset = PRESETS[provider];
  if (!preset) {
    throw new Error(`Unknown AI_PROVIDER "${provider}". Use one of: ${Object.keys(PRESETS).join(', ')}`);
  }
  const model = override.model ?? config.AI_MODEL ?? preset.model;
  if (!model) throw new Error(`Set AI_MODEL in .env for AI_PROVIDER=${provider}.`);
  return {
    provider,
    model,
    baseUrl: override.baseUrl ?? config.AI_BASE_URL ?? preset.baseUrl,
    apiKey: override.apiKey ?? config.AI_API_KEY ?? (preset.keyEnv ? process.env[preset.keyEnv] : undefined),
    apiKeyHeader: override.apiKeyHeader ?? config.AI_API_KEY_HEADER ?? preset.keyHeader,
    effort: override.effort ?? config.AI_EFFORT,
  };
}

export function createChatModel(override: Partial<AiSettings> = {}): ChatModel {
  const s = resolveAiSettings(override);
  if (CLAUDE_PROVIDERS.has(s.provider)) return new ClaudeModel(s);
  if (s.provider === 'gemini') return new GeminiModel(s);
  if (!s.baseUrl) throw new Error(`Set AI_BASE_URL in .env for AI_PROVIDER=${s.provider}.`);
  return new OpenAICompatibleModel({ ...s, baseUrl: s.baseUrl });
}
