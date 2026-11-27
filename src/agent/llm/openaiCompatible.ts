import type { AiSettings, ChatMessage, ChatModel, ToolDef, TurnResult } from './types';

/**
 * Any provider that speaks the OpenAI "chat completions" format: OpenAI, Azure OpenAI, Google Gemini,
 * Mistral, Groq, OpenRouter, Together, DeepSeek, Ollama and LM Studio on your laptop, or a company AI gateway.
 * Uses plain HTTPS, so there is no vendor SDK to install or keep up to date.
 */
export class OpenAICompatibleModel implements ChatModel {
  readonly label: string;

  constructor(private readonly s: AiSettings & { baseUrl: string }) {
    this.label = `${s.provider}/${s.model}`;
  }

  async turn(system: string, messages: ChatMessage[], tools: ToolDef[]): Promise<TurnResult> {
    const body = {
      model: this.s.model,
      messages: [{ role: 'system', content: system }, ...toOpenAI(messages)],
      tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })),
      tool_choice: 'auto',
    };
    const json = await this.post(body);
    const choice = json.choices?.[0];
    if (!choice) throw new Error(`${this.label}: empty response ${JSON.stringify(json).slice(0, 300)}`);
    const msg = choice.message ?? {};
    const toolCalls = (msg.tool_calls ?? []).map((tc: any, i: number) => ({
      id: tc.id || `call_${Date.now()}_${i}`,
      name: tc.function?.name,
      input: parseArgs(tc.function?.arguments),
    }));
    const text = typeof msg.content === 'string' ? msg.content.trim() : '';
    return {
      text,
      toolCalls,
      stop:
        choice.finish_reason === 'content_filter'
          ? 'refusal'
          : choice.finish_reason === 'length'
            ? 'max_tokens'
            : toolCalls.length
              ? 'tool_use'
              : 'end',
      usage: {
        input: json.usage?.prompt_tokens ?? 0,
        output: json.usage?.completion_tokens ?? 0,
        cacheRead: json.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
    };
  }

  /** POST with retries: free tiers often answer 429 (too many requests) when used quickly. */
  private async post(body: unknown, attempt = 0): Promise<any> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.s.apiKey) {
      const h = this.s.apiKeyHeader ?? 'Authorization';
      headers[h] = h.toLowerCase() === 'authorization' ? `Bearer ${this.s.apiKey}` : this.s.apiKey;
    }
    const url = `${this.s.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    } catch (e) {
      if (attempt < 4) return this.retry(body, attempt, 2000);
      throw new Error(`${this.label}: cannot reach ${url} (${(e as Error).message}). Is the server running / the URL right?`);
    }
    if (res.ok) return res.json();
    const retriable = res.status === 429 || res.status >= 500;
    if (retriable && attempt < 6) {
      const after = Number(res.headers.get('retry-after'));
      return this.retry(body, attempt, Number.isFinite(after) && after > 0 ? after * 1000 : 0);
    }
    throw new Error(`${this.label}: HTTP ${res.status} ${(await res.text()).slice(0, 500)}`);
  }

  private async retry(body: unknown, attempt: number, waitMs: number) {
    const wait = waitMs || Math.min(60_000, 2000 * 2 ** attempt);
    await new Promise((r) => setTimeout(r, wait));
    return this.post(body, attempt + 1);
  }
}

function parseArgs(args: unknown): unknown {
  if (typeof args !== 'string') return args ?? {};
  try {
    return args.trim() ? JSON.parse(args) : {};
  } catch {
    return args; // the step agent reports invalid input back to the model
  }
}

const KEEP_FULL_TOOL_MESSAGES = 3;

function toOpenAI(messages: ChatMessage[]): unknown[] {
  // Older page snapshots are shortened so long steps do not overflow smaller models' context.
  const toolIdx = messages.map((m, i) => (m.role === 'tool' ? i : -1)).filter((i) => i >= 0);
  const keepFrom = toolIdx.length > KEEP_FULL_TOOL_MESSAGES ? toolIdx[toolIdx.length - KEEP_FULL_TOOL_MESSAGES] : 0;

  const out: unknown[] = [];
  messages.forEach((m, i) => {
    if (m.role === 'user') out.push({ role: 'user', content: m.text });
    else if (m.role === 'assistant') {
      out.push({
        role: 'assistant',
        content: m.text || null,
        ...(m.toolCalls.length
          ? {
              tool_calls: m.toolCalls.map((t) => ({
                id: t.id,
                type: 'function',
                function: { name: t.name, arguments: typeof t.input === 'string' ? t.input : JSON.stringify(t.input) },
              })),
            }
          : {}),
      });
    } else {
      const old = i < keepFrom;
      for (const r of m.results) {
        const text = old && r.text.length > 400 ? `${r.text.slice(0, 400)}\n[older page snapshot removed]` : r.text;
        out.push({ role: 'tool', tool_call_id: r.id, content: text });
      }
      // Tool messages cannot carry images in this format, so screenshots follow as a user message.
      const images = old ? [] : m.results.filter((r) => r.image);
      if (images.length) {
        out.push({
          role: 'user',
          content: [
            { type: 'text', text: 'Screenshot(s) requested by the tool call above:' },
            ...images.map((r) => ({ type: 'image_url', image_url: { url: `data:image/png;base64,${r.image}` } })),
          ],
        });
      }
    }
  });
  return out;
}
