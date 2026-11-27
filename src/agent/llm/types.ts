/**
 * Provider-neutral chat model interface. Every AI provider (Claude, Gemini, Ollama, OpenAI, Azure,
 * Mistral, Groq, OpenRouter, a company gateway, ...) is wrapped behind this, so the step agent never
 * depends on one vendor.
 */
export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties?: Record<string, unknown>; required?: string[]; [k: string]: unknown };
}

export interface ToolCall {
  id: string;
  name: string;
  /** Parsed arguments, or a string when the model produced invalid JSON. */
  input: unknown;
}

export interface ToolResult {
  id: string;
  text: string;
  image?: string; // base64 PNG
  isError?: boolean;
}

export type ChatMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; toolCalls: ToolCall[]; raw?: unknown }
  | { role: 'tool'; results: ToolResult[] };

export interface TurnResult {
  text: string;
  toolCalls: ToolCall[];
  stop: 'tool_use' | 'end' | 'refusal' | 'max_tokens';
  /** Provider-specific assistant content to send back unchanged (e.g. Claude thinking blocks). */
  raw?: unknown;
  usage: { input: number; output: number; cacheRead: number };
}

export interface ChatModel {
  /** e.g. "anthropic/claude-opus-5-5" - shown in reports. */
  label: string;
  turn(system: string, messages: ChatMessage[], tools: ToolDef[]): Promise<TurnResult>;
}

export interface AiSettings {
  provider: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  apiKeyHeader?: string;
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}
