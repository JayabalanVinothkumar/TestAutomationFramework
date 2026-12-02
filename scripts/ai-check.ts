import { createChatModel } from '../src/agent/llm';
import { TOOLS } from '../src/agent/tools';

/** Quick check that the AI in .env answers and can use the framework's tools. No browser, no Salesforce. */
async function main() {
  const model = createChatModel();
  console.log(`Checking ${model.label} ...`);
  const r = await model.turn(
    'You are testing a connection. Always answer by calling a tool.',
    [{ role: 'user', text: 'Call the complete_step tool with status "passed" and actual_result "AI connection works".' }],
    TOOLS,
  );
  const call = r.toolCalls.find((t) => t.name === 'complete_step');
  if (call) {
    console.log(`OK: the AI answered with a tool call: ${JSON.stringify(call.input)}`);
    console.log(`Tokens used: ${r.usage.input} in / ${r.usage.output} out`);
  } else {
    console.log(`The AI answered but did not use the tool (stop: ${r.stop}). Text: ${r.text || '(none)'}`);
    console.log('This model may not support tools well. Try another AI_MODEL.');
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`AI check failed: ${(e as Error).message}`);
  process.exit(1);
});
