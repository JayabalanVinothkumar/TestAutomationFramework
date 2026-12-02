import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { Executor, RunVariables } from '../src/agent/executor';
import { StepAgent } from '../src/agent/stepAgent';
import { createChatModel } from '../src/agent/llm';
import { modules } from '../src/modules';
import type { TestCase } from '../src/model';

const mockUrl = 'file://' + path.join(__dirname, 'mock-cpq.html');

/**
 * A fake "OpenAI-compatible" AI server that answers with scripted tool calls. Proves the whole AI loop
 * (prompt -> tool calls -> browser -> results -> complete_step) works for any OpenAI-style provider
 * (Gemini, Ollama, OpenAI, Azure, Mistral, Groq, OpenRouter, ...) without calling a real AI.
 */
test('the step agent completes a CPQ step through an OpenAI-compatible provider', async ({ page }) => {
  const requests: any[] = [];
  let turn = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = JSON.parse(body);
      requests.push({ url: req.url, auth: req.headers.authorization, json });
      const text = json.messages.map((m: any) => (typeof m.content === 'string' ? m.content : '')).join('\n');
      const ref = (role: string, name: string) => {
        const all = [...text.matchAll(new RegExp(`- ${role} "${name}"[^\\n]*\\[ref=(\\w+)\\]`, 'g'))];
        return all[all.length - 1]?.[1];
      };
      let n = 0;
      const call = (name: string, args: unknown) => ({ id: `c${turn}_${n++}`, type: 'function', function: { name, arguments: JSON.stringify(args) } });
      const script = [
        () => [call('browser_click', { ref: ref('button', 'Edit Lines'), element: 'Edit Lines' })],
        () => [
          call('browser_fill', { ref: ref('textbox', 'Product code'), element: 'Product code', value: 'NIM-1000' }),
          call('browser_fill', { ref: ref('textbox', 'Quantity'), element: 'Quantity', value: '2' }),
        ],
        () => [call('browser_click', { ref: ref('button', 'Calculate'), element: 'Calculate' })],
        () => [call('verify_text', { ref: ref('status', 'Net Total'), element: 'Net Total', expected: '500.00', match: 'equals' })],
        () => [call('complete_step', { status: 'passed', actual_result: 'Net total is 500.00' })],
      ];
      const tool_calls = script[Math.min(turn++, script.length - 1)]();
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls } }],
          usage: { prompt_tokens: 1000, completion_tokens: 50 },
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;

  try {
    await page.goto(mockUrl);
    const model = createChatModel({ provider: 'openai-compatible', model: 'fake-model', baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'test-key' });
    const agent = new StepAgent(modules[0], model);
    const tc: TestCase = {
      key: 'FAKE-1',
      name: 'Fake',
      source: 'manual',
      steps: [{ index: 1, description: 'Add NIM-1000 with quantity 2 and calculate', expectedResult: 'Net total 500.00' }],
    };
    const result = await agent.run(tc, tc.steps[0], [], new Executor(page, new RunVariables()));

    expect(result.status, result.log.join('\n')).toBe('passed');
    expect(result.actions.map((a) => a.tool)).toEqual(['browser_click', 'browser_fill', 'browser_fill', 'browser_click', 'verify_text']);
    expect(result.usage.input).toBe(5000);
    // Request shape: OpenAI chat format, system prompt first, bearer key, tool results linked by id.
    expect(requests[0].url).toBe('/v1/chat/completions');
    expect(requests[0].auth).toBe('Bearer test-key');
    expect(requests[0].json.messages[0].role).toBe('system');
    expect(requests[0].json.tools.map((t: any) => t.function.name)).toContain('complete_step');
    const toolMsgs = requests[2].json.messages.filter((m: any) => m.role === 'tool');
    expect(toolMsgs.map((m: any) => m.tool_call_id)).toEqual(['c1_0', 'c2_0', 'c2_1']);
  } finally {
    server.close();
  }
});

test('the step agent completes a CPQ step through the native Gemini API', async ({ page }) => {
  const requests: any[] = [];
  let turn = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const json = JSON.parse(body);
      requests.push({ url: req.url, key: req.headers['x-goog-api-key'], json });
      const text = json.contents
        .flatMap((c: any) => c.parts)
        .map((p: any) => p.text ?? p.functionResponse?.response?.result ?? '')
        .join('\n');
      const ref = (role: string, name: string) => {
        const all = [...text.matchAll(new RegExp(`- ${role} "${name}"[^\\n]*\\[ref=(\\w+)\\]`, 'g'))];
        return all[all.length - 1]?.[1];
      };
      const fc = (name: string, args: unknown) => ({ functionCall: { name, args }, thoughtSignature: `sig-${turn}` });
      const script = [
        () => [fc('browser_click', { ref: ref('button', 'Edit Lines'), element: 'Edit Lines' })],
        () => [
          fc('browser_fill', { ref: ref('textbox', 'Product code'), element: 'Product code', value: 'NIM-1000' }),
          fc('browser_fill', { ref: ref('textbox', 'Quantity'), element: 'Quantity', value: '3' }),
        ],
        () => [fc('browser_click', { ref: ref('button', 'Calculate'), element: 'Calculate' })],
        () => [fc('verify_text', { ref: ref('status', 'Net Total'), element: 'Net Total', expected: '750.00', match: 'equals' })],
        () => [fc('complete_step', { status: 'passed', actual_result: 'Net total is 750.00' })],
      ];
      const parts = script[Math.min(turn++, script.length - 1)]();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 40 } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  try {
    await page.goto(mockUrl);
    const model = createChatModel({ provider: 'gemini', model: 'gemini-3.8-flash', baseUrl: `http://127.0.0.1:${port}/v1beta`, apiKey: 'g-key' });
    const agent = new StepAgent(modules[0], model);
    const tc: TestCase = { key: 'FAKE-2', name: 'Fake', source: 'manual', steps: [{ index: 1, description: 'Add NIM-1000 x3 and calculate', expectedResult: 'Net total 750.00' }] };
    const result = await agent.run(tc, tc.steps[0], [], new Executor(page, new RunVariables()));

    expect(result.status, result.log.join('\n')).toBe('passed');
    expect(requests[0].url).toBe('/v1beta/models/gemini-3.8-flash:generateContent');
    expect(requests[0].key).toBe('g-key');
    expect(JSON.stringify(requests[0].json.tools)).not.toContain('additionalProperties');
    // The model's own parts (with thought signatures) are sent back unchanged, then the function responses.
    const second = requests[1].json.contents;
    expect(second[1]).toEqual({ role: 'model', parts: [{ functionCall: expect.any(Object), thoughtSignature: 'sig-1' }] });
    expect(second[2].parts[0].functionResponse.name).toBe('browser_click');
  } finally {
    server.close();
  }
});

test('an overloaded Gemini model (HTTP 503) switches to a fallback model', async () => {
  const urls: string[] = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      urls.push(req.url!);
      res.setHeader('Content-Type', 'application/json');
      if (req.url!.includes('busy-model')) {
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { code: 503, message: 'high demand' } }));
      } else {
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] }, finishReason: 'STOP' }] }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  process.env.AI_FALLBACK_MODELS = 'spare-model';
  try {
    const model = createChatModel({ provider: 'gemini', model: 'busy-model', baseUrl: `http://127.0.0.1:${port}/v1beta`, apiKey: 'k' });
    const r = await model.turn('sys', [{ role: 'user', text: 'hi' }], []);
    expect(r.text).toBe('OK');
    expect(model.label).toBe('gemini/spare-model');
    expect(urls.filter((u) => u.includes('busy-model')).length).toBe(3);
  } finally {
    delete process.env.AI_FALLBACK_MODELS;
    server.close();
  }
});

test('provider presets resolve without code changes', async () => {
  const gemini = createChatModel({ provider: 'gemini', apiKey: 'x' });
  expect(gemini.label).toBe('gemini/gemini-3.8-flash');
  const ollama = createChatModel({ provider: 'ollama' });
  expect(ollama.label).toBe('ollama/qwen3.5:9b');
  expect(() => createChatModel({ provider: 'not-a-provider' })).toThrow(/Unknown AI_PROVIDER/);
});
