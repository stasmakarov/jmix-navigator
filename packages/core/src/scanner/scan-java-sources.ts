import path from 'node:path';

import type { GradleModuleInfo } from '../model/index.js';
import type {
  AttributeFact,
  EntityFact,
  EnumFact,
  EnumValueFact,
  RelationFact,
  ScanGap,
  ViewFact,
} from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { extractJavaFileFacts } from './java/extract-file-facts.js';

export interface JavaScanAccum {
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
  enums: EnumFact[];
  enumValues: EnumValueFact[];
  views: ViewFact[];
  gaps: ScanGap[];
}

export async function scanJavaSources(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<JavaScanAccum> {
  const accum: JavaScanAccum = {
    entities: [],
    attributes: [],
    relations: [],
    enums: [],
    enumValues: [],
    views: [],
    gaps: [],
  };

  for (const mod of modules) {
    for (const javaRel of mod.discoveredFiles.javaFiles) {
      const abs = path.join(workspaceRoot, javaRel);
      const text = await readTextFileOrNull(abs);
      if (text === null) {
        accum.gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read Java source file',
          path: javaRel,
        });
        continue;
      }

      const facts = extractJavaFileFacts(text, javaRel, mod.id);
      accum.gaps.push(...facts.gaps);
      accum.entities.push(...facts.entities);
      accum.attributes.push(...facts.attributes);
      accum.relations.push(...facts.relations);
      accum.enums.push(...facts.enums);
      accum.enumValues.push(...facts.enumValues);
      accum.views.push(...facts.views);
    }
  }

  return accum;
}