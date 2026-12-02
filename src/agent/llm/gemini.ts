import type { AiSettings, ChatMessage, ChatModel, ToolCall, ToolDef, TurnResult } from './types';

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Google Gemini through its native API (generateContent). Used instead of Google's OpenAI-style
 * endpoint because the native API is the one Google documents first, and it carries Gemini's
 * "thought signatures" correctly between tool calls.
 */
export class GeminiModel implements ChatModel {
  readonly label: string;
  private base: string;

  constructor(private readonly s: AiSettings) {
    if (!s.apiKey) throw new Error('AI_PROVIDER=gemini needs AI_API_KEY (or GEMINI_API_KEY) in .env.');
    this.base = (s.baseUrl && !s.baseUrl.includes('/openai') ? s.baseUrl : DEFAULT_BASE).replace(/\/+$/, '');
    this.label = `gemini/${s.model}`;
  }

  async turn(system: string, messages: ChatMessage[], tools: ToolDef[]): Promise<TurnResult> {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: toGemini(messages),
      tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: clean(t.input_schema) })) }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    };
    const json = await this.post(`${this.base}/models/${encodeURIComponent(this.s.model)}:generateContent`, body);
    const cand = json.candidates?.[0];
    if (!cand) {
      const reason = json.promptFeedback?.blockReason;
      if (reason) return { text: '', toolCalls: [], stop: 'refusal', usage: usage(json) };
      throw new Error(`${this.label}: empty response ${JSON.stringify(json).slice(0, 300)}`);
    }
    const parts: any[] = cand.content?.parts ?? [];
    const toolCalls: ToolCall[] = parts
      .filter((p) => p.functionCall)
      .map((p, i) => ({ id: p.functionCall.id || `${p.functionCall.name}#${i}`, name: p.functionCall.name, input: p.functionCall.args ?? {} }));
    const text = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('\n')
      .trim();
    const finish = cand.finishReason as string | undefined;
    return {
      text,
      toolCalls,
      stop: ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(finish ?? '')
        ? 'refusal'
        : finish === 'MAX_TOKENS'
          ? 'max_tokens'
          : toolCalls.length
            ? 'tool_use'
            : 'end',
      raw: parts, // sent back unchanged so Gemini keeps its thought signatures
      usage: usage(json),
    };
  }

  /** POST with retries: the free tier answers 429 when the per-minute limit is reached. */
  private async post(url: string, body: unknown, attempt = 0): Promise<any> {
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.s.apiKey! },
        body: JSON.stringify(body),
      });
    } catch (e) {
      if (attempt < 4) return this.wait(attempt, 0).then(() => this.post(url, body, attempt + 1));
      throw new Error(`${this.label}: cannot reach Google (${(e as Error).message}). Proxy or network issue?`);
    }
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const after = Number(res.headers.get('retry-after'));
      await this.wait(attempt, Number.isFinite(after) && after > 0 ? after * 1000 : 0);
      return this.post(url, body, attempt + 1);
    }
    throw new Error(`${this.label}: HTTP ${res.status} ${(await res.text()).slice(0, 600)}`);
  }

  private wait(attempt: number, ms: number) {
    return new Promise((r) => setTimeout(r, ms || Math.min(60_000, 3000 * 2 ** attempt)));
  }
}

function usage(json: any) {
  const u = json.usageMetadata ?? {};
  return { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cacheRead: u.cachedContentTokenCount ?? 0 };
}

/** Gemini's function schema is a subset of JSON Schema: drop the keywords it does not accept. */
function clean(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(clean);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties' || k === '$schema') continue;
    out[k] = clean(v);
  }
  return out;
}

const KEEP_FULL_TOOL_MESSAGES = 3;

function toGemini(messages: ChatMessage[]): unknown[] {
  const toolIdx = messages.map((m, i) => (m.role === 'tool' ? i : -1)).filter((i) => i >= 0);
  const keepFrom = toolIdx.length > KEEP_FULL_TOOL_MESSAGES ? toolIdx[toolIdx.length - KEEP_FULL_TOOL_MESSAGES] : 0;
  const names = new Map<string, string>();

  return messages.map((m, i) => {
    if (m.role === 'user') return { role: 'user', parts: [{ text: m.text }] };
    if (m.role === 'assistant') {
      m.toolCalls.forEach((t) => names.set(t.id, t.name));
      const parts = (m.raw as unknown[]) ?? [
        ...(m.text ? [{ text: m.text }] : []),
        ...m.toolCalls.map((t) => ({ functionCall: { name: t.name, args: t.input } })),
      ];
      return { role: 'model', parts };
    }
    const old = i < keepFrom;
    const parts: unknown[] = m.results.map((r) => {
      const text = old && r.text.length > 400 ? `${r.text.slice(0, 400)}\n[older page snapshot removed]` : r.text;
      const name = names.get(r.id) ?? r.id.split('#')[0];
      const id = r.id.includes('#') ? undefined : r.id;
      return { functionResponse: { name, ...(id ? { id } : {}), response: r.isError ? { error: text } : { result: text } } };
    });
    if (!old) for (const r of m.results) if (r.image) parts.push({ inlineData: { mimeType: 'image/png', data: r.image } });
    return { role: 'user', parts };
  });
}
