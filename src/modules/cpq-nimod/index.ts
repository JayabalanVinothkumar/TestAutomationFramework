import fs from 'node:fs';
import path from 'node:path';
import type { AppModule } from '../types';
import { config } from '../../config';
import { waitForLightning } from '../../salesforce/lightning';

export const cpqNimod: AppModule = {
  id: 'cpq-nimod',
  title: 'Salesforce CPQ - NIMOD',
  knowledge: fs.readFileSync(path.join(__dirname, 'knowledge.md'), 'utf8'),
  matches: (tc) =>
    tc.module === 'cpq-nimod' ||
    (tc.labels ?? []).some((l) => /nimod/i.test(l)) ||
    /^NIMOD-/i.test(tc.key),
  async beforeTest(page) {
    if (config.SF_BASE_URL) {
      await page.goto(`${config.SF_BASE_URL}/lightning/page/home`);
      await waitForLightning(page);
    }
  },
};
