/** A test case in a source-neutral shape (Zephyr Scale, Zephyr Squad, Excel, ...). */
export interface TestCase {
  key: string;
  name: string;
  objective?: string;
  precondition?: string;
  labels?: string[];
  folder?: string;
  /** Which module (knowledge pack) the AI should use, e.g. "cpq-nimod". */
  module?: string;
  source: 'zephyr-scale' | 'file' | 'manual';
  steps: TestStep[];
}

export interface TestStep {
  index: number;
  description: string;
  testData?: string;
  expectedResult?: string;
}

export type StepStatus = 'passed' | 'failed' | 'blocked';

export interface StepOutcome {
  step: TestStep;
  status: StepStatus;
  actualResult: string;
  mode: 'replay' | 'ai';
  durationMs: number;
}
