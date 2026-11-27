import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config';
import type { TestStep } from '../model';
import type { RecordedAction } from './executor';

interface RecordingFile {
  testCaseKey: string;
  steps: Record<string, { fingerprint: string; recordedAt: string; actions: RecordedAction[] }>;
}

/**
 * Successful AI runs are saved per step. Next time the same step runs, the actions are replayed
 * without calling the AI (fast and free). If the Zephyr step text changes, the recording is ignored.
 */
export class Recordings {
  private file: string;
  private data: RecordingFile;

  constructor(testCaseKey: string) {
    this.file = path.join(config.paths.recordings, `${testCaseKey}.json`);
    this.data = fs.existsSync(this.file)
      ? JSON.parse(fs.readFileSync(this.file, 'utf8'))
      : { testCaseKey, steps: {} };
  }

  static fingerprint(step: TestStep): string {
    return crypto
      .createHash('sha256')
      .update([step.description, step.testData ?? '', step.expectedResult ?? ''].join('\u0000'))
      .digest('hex')
      .slice(0, 16);
  }

  get(step: TestStep): RecordedAction[] | undefined {
    const r = this.data.steps[String(step.index)];
    return r && r.fingerprint === Recordings.fingerprint(step) ? r.actions : undefined;
  }

  save(step: TestStep, actions: RecordedAction[]) {
    this.data.steps[String(step.index)] = {
      fingerprint: Recordings.fingerprint(step),
      recordedAt: new Date().toISOString(),
      actions,
    };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2) + '\n');
  }
}
