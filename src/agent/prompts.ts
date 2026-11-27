import { availablePlaceholders } from '../config';
import type { TestCase, TestStep, StepOutcome } from '../model';
import type { AppModule } from '../modules/types';

/** Stable instructions (cached by the API across steps, so they are cheap after the first call). */
export function systemPrompt(mod: AppModule): string {
  return `You are a meticulous QA test executor for Salesforce. You execute ONE manual test step at a time in a real browser, exactly as a careful human tester would, and report the result.

How you work:
- You receive the test case context, the current step (action, test data, expected result) and an accessibility snapshot of the page. Elements have refs like [ref=e12]; iframes (e.g. the CPQ Quote Line Editor) have refs like f1e7. Use refs only from the most recent snapshot.
- Perform the step's action with the browser tools. After each action you get the new page state.
- Then check EVERY expected result with verify_text (or read_text when you only need a value). If there is no expected result, verify something that proves the action worked (for example a success toast or the new page title).
- Finish with complete_step. Use "passed" only if all expected results were verified. Use "failed" when the application behaves differently from the expected result: that is a defect, so do not try to work around it. Use "blocked" when you cannot execute the step (missing data, no access, element genuinely absent, ambiguous instruction).
- Do only what the step asks. Do not perform later steps, do not create extra records, do not change unrelated data.
- Be efficient: prefer acting on the snapshot over taking screenshots. Use browser_snapshot with "contains" to search large pages.
- Salesforce is slow: if something is not there yet, wait briefly and take a new snapshot before concluding it is missing.
- Never type real passwords. Use placeholders exactly as written, e.g. {{SF_PASSWORD}}; the framework fills them in.

Placeholders available: ${availablePlaceholders().map((p) => `{{${p}}}`).join(', ') || '(none)'}

=== Module knowledge: ${mod.title} ===
${mod.knowledge}`;
}

export function stepPrompt(
  tc: TestCase,
  step: TestStep,
  previous: StepOutcome[],
  pageState: string,
  variables: string[],
  note?: string,
): string {
  const history = previous.length
    ? previous.map((o) => `  ${o.step.index}. [${o.status}] ${o.step.description} -> ${o.actualResult}`).join('\n')
    : '  (this is the first step)';
  return `Test case ${tc.key}: ${tc.name}
${tc.objective ? `Objective: ${tc.objective}\n` : ''}${tc.precondition ? `Precondition: ${tc.precondition}\n` : ''}
Steps already executed:
${history}
${variables.length ? `\nSaved values you can use: ${variables.map((v) => `{{${v}}}`).join(', ')}\n` : ''}
=== CURRENT STEP ${step.index} of ${tc.steps.length} ===
Action: ${step.description}
Test data: ${step.testData ?? '(none)'}
Expected result: ${step.expectedResult ?? '(none given)'}
${note ? `\nNote: ${note}\n` : ''}
Current page:
${pageState}`;
}
