import path from 'node:path';

import type { GradleModuleInfo } from '../model/index.js';
import type {
  LiquibaseChangelogFact,
  LiquibaseChangesetFact,
  LiquibaseOperationFact,
  ScanGap,
} from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { sortLiquibaseOperationsInPlace } from './liquibase-op-order.js';
import { parseLiquibaseChangelogXml } from './xml/parse-liquibase.js';

export interface LiquibaseScanAccum {
  liquibaseChangelogs: LiquibaseChangelogFact[];
  liquibaseChangesets: LiquibaseChangesetFact[];
  liquibaseOperations: LiquibaseOperationFact[];
  gaps: ScanGap[];
}

export async function scanLiquibase(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<LiquibaseScanAccum> {
  const accum: LiquibaseScanAccum = {
    liquibaseChangelogs: [],
    liquibaseChangesets: [],
    liquibaseOperations: [],
    gaps: [],
  };

  for (const mod of modules) {
    for (const xmlRel of mod.discoveredFiles.liquibaseFiles) {
      const abs = path.join(workspaceRoot, xmlRel);
      const text = await readTextFileOrNull(abs);
      if (text === null) {
        accum.gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read Liquibase changelog XML',
          path: xmlRel,
        });
        continue;
      }
      const parsed = parseLiquibaseChangelogXml(text, xmlRel, mod.id);
      accum.gaps.push(...parsed.gaps);
      if (parsed.changelog) {
        accum.liquibaseChangelogs.push(parsed.changelog);
      }
      accum.liquibaseChangesets.push(...parsed.changesets);
      accum.liquibaseOperations.push(...parsed.operations);
    }
  }

  accum.liquibaseChangelogs.sort((a, b) => a.id.localeCompare(b.id));
  accum.liquibaseChangesets.sort((a, b) => a.id.localeCompare(b.id));
  sortLiquibaseOperationsInPlace(accum.liquibaseOperations);

  return accum;
}