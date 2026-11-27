import { config } from '../config';
import type { TestCase } from '../model';
import type { AppModule } from './types';
import { cpqNimod } from './cpq-nimod';

/** Register new modules here. Order matters: the first module whose matches() returns true wins. */
export const modules: AppModule[] = [cpqNimod];

export function moduleFor(tc: TestCase): AppModule {
  return (
    modules.find((m) => m.matches(tc)) ??
    modules.find((m) => m.id === config.DEFAULT_MODULE) ??
    modules[0]
  );
}
