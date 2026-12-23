import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { scanProject } from '../discovery/scan-project.js';
import { SCHEMA_VERSION } from '../model/index.js';
import {
  collectBuildMetadata,
  gradleDependsOnEdgesFromMetadata,
} from './build-metadata.js';
import { extractModuleEdges } from './extract-edges.js';
import {
  buildOverridesViewEdges,
  collectExternalAddons,
  computeAppClosures,
  computeModuleCouplings,
  detectBoundaryFindings,
  detectConflicts,
  extractMenuToViewEdges,
  mergeEdges,
} from './analyze-modules.js';
import { applyCursorIgnoreToModuleMap } from './filter-cursorignore.js';
import type { AnalyzeModuleMapOptions, ModuleMapEdge, ModuleMapResult } from './types.js';

const FLOW_UI_IMPORT_RE = /import\s+io\.jmix\.flowui[\w.]*/;

export async function analyzeModuleMap(
  workspaceRoot: string,
  options: AnalyzeModuleMapOptions = {},
): Promise<ModuleMapResult> {
  const respectCursorIgnore = options.respectCursorIgnore ?? true;
  const root = path.resolve(workspaceRoot);

  const meta = await collectBuildMetadata(root);
  const scan = await scanProject(root);

  const gradleEdges: ModuleMapEdge[] = gradleDependsOnEdgesFromMetadata(
    meta.gradleModules,
    meta.parsedByModuleId,
    meta.coordinateToModuleId,
  ).map((e) => ({
    from: e.from,
    to: e.to,
    kind: 'gradleDependsOn' as const,
    evidence: e.evidence,
  }));

  const sourceEdges = extractModuleEdges({
    workspaceRoot: root,
    gradleModules: meta.gradleModules,
    scan,
    respectCursorIgnore,
  });

  const preliminary = mergeEdges(gradleEdges, sourceEdges);
  const appClosuresSeed = computeAppClosures(meta.modules, preliminary);
  const menuEdges = extractMenuToViewEdges(scan, meta.gradleModules, appClosuresSeed);
  const overrideEdges = buildOverridesViewEdges(scan, appClosuresSeed, root);
  const edges = mergeEdges(gradleEdges, sourceEdges, menuEdges, overrideEdges);
  const appClosures = computeAppClosures(meta.modules, edges);

  const couplings = computeModuleCouplings(edges);
  const conflicts = detectConflicts(scan, appClosures);

  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(root) : undefined;
  const javaSnippets: { moduleId: string; file: string; line: number; text: string }[] = [];
  for (const mod of meta.modules) {
    const gradleMod = meta.gradleModules.find((m) => m.id === mod.id);
    if (!gradleMod) {
      continue;
    }
    for (const javaFile of gradleMod.discoveredFiles.javaFiles) {
      const posix = javaFile.replace(/\\/g, '/');
      if (posix.includes('/src/test/')) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }
      try {
        const text = readFileSync(path.join(root, javaFile), 'utf8');
        const importLines = text.split('\n');
        importLines.forEach((line, idx) => {
          if (FLOW_UI_IMPORT_RE.test(line)) {
            javaSnippets.push({
              moduleId: mod.id,
              file: javaFile,
              line: idx + 1,
              text: line,
            });
          }
        });
      } catch {
        // skip
      }
    }
  }

  const findings = detectBoundaryFindings(meta.modules, meta.builds, javaSnippets);

  const externalAddons = collectExternalAddons(
    meta.gradleModules,
    meta.parsedByModuleId,
    meta.coordinateToModuleId,
  );

  let result: ModuleMapResult = {
    schemaVersion: SCHEMA_VERSION,
    builds: meta.builds,
    modules: meta.modules,
    edges,
    couplings,
    appClosures,
    conflicts,
    findings,
    externalAddons,
  };

  if (ignoreRules) {
    result = applyCursorIgnoreToModuleMap(result, ignoreRules);
  }

  return result;
}