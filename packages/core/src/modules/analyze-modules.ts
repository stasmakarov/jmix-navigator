import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { ProjectScanResult } from '../model/index.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import { buildCompilationUnitContext, resolveJavaTypeName } from '../scanner/java/imports.js';
import {
  childTokens,
  findNodesByName,
  firstChild,
  sliceSource,
} from '../scanner/java/cst-helpers.js';
import type {
  BuildMapEntry,
  ModuleConflict,
  ModuleCoupling,
  ModuleEvidence,
  ModuleFinding,
  ModuleMapEdge,
  ModuleMapModule,
} from './types.js';
import type { GradleModuleInfo } from '../model/index.js';
import type { ParsedModuleBuildFile } from './build-metadata.js';
import {
  buildGradleFileForDir,
  moduleIdForPath,
  normalizeWorkspaceRelativePath,
} from './module-paths.js';
import { dedupeEvidence } from './module-evidence.js';

export function extractMenuToViewEdges(
  scan: ProjectScanResult,
  gradleModules: GradleModuleInfo[],
  appClosures: Record<string, string[]>,
): ModuleMapEdge[] {
  const edgeMap = new Map<string, ModuleMapEdge>();

  for (const closure of Object.values(appClosures)) {
    const closureSet = new Set(closure);
    for (const item of scan.menuItems) {
      const viewId = item.resolvedViewId ?? item.viewId;
      if (!viewId) {
        continue;
      }
      const menuMod = moduleIdForPath(item.provenance.file, gradleModules);
      if (!menuMod || !closureSet.has(menuMod)) {
        continue;
      }
      for (const targetView of scan.views) {
        if (targetView.viewId !== viewId) {
          continue;
        }
        if (!closureSet.has(targetView.moduleId)) {
          continue;
        }
        if (targetView.moduleId === menuMod) {
          continue;
        }
        const key = `menuToView|${menuMod}|${targetView.moduleId}`;
        const evidence: ModuleEvidence = {
          file: normalizeWorkspaceRelativePath(item.provenance.file),
          line: item.provenance.line,
          detail: `menu item ${item.itemId} → view ${viewId}`,
        };
        const existing = edgeMap.get(key);
        if (existing) {
          existing.evidence.push(evidence);
        } else {
          edgeMap.set(key, {
            from: menuMod,
            to: targetView.moduleId,
            kind: 'menuToView',
            evidence: [evidence],
          });
        }
      }
    }
  }

  const edges = [...edgeMap.values()];
  for (const e of edges) {
    e.evidence = dedupeEvidence(e.evidence);
  }
  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return edges;
}

export function computeAppClosures(
  modules: ModuleMapModule[],
  edges: ModuleMapEdge[],
): Record<string, string[]> {
  const gradleAdj = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.kind !== 'gradleDependsOn') {
      continue;
    }
    const set = gradleAdj.get(edge.from) ?? new Set<string>();
    set.add(edge.to);
    gradleAdj.set(edge.from, set);
  }

  const closures: Record<string, string[]> = {};
  const appModules = modules.filter((m) => m.role === 'app');

  for (const app of appModules) {
    const visited = new Set<string>([app.id]);
    const queue = [app.id];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of gradleAdj.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    closures[app.id] = [...visited].sort();
  }
  return closures;
}

export function buildOverridesViewEdges(
  scan: ProjectScanResult,
  appClosures: Record<string, string[]>,
  workspaceRoot: string,
): ModuleMapEdge[] {
  const controllerFqnToModule = new Map<string, string>();
  for (const view of scan.views) {
    if (view.controllerFqn) {
      controllerFqnToModule.set(view.controllerFqn, view.moduleId);
    }
  }

  const viewParentModule = new Map<string, string>();
  for (const view of scan.views) {
    if (!view.controllerFqn || !view.controllerFile) {
      continue;
    }
    const superFqn = resolveViewControllerSuperclassFqn(
      workspaceRoot,
      view.controllerFile,
      view.controllerFqn,
    );
    if (!superFqn) {
      continue;
    }
    const parentModule = controllerFqnToModule.get(superFqn);
    if (parentModule && parentModule !== view.moduleId) {
      viewParentModule.set(view.moduleId, parentModule);
    }
  }

  const edges: ModuleMapEdge[] = [];

  for (const closure of Object.values(appClosures)) {
    const closureSet = new Set(closure);
    const viewsInClosure = scan.views.filter((v) => closureSet.has(v.moduleId) && v.viewId);
    const byViewId = new Map<string, typeof viewsInClosure>();
    for (const v of viewsInClosure) {
      const arr = byViewId.get(v.viewId) ?? [];
      arr.push(v);
      byViewId.set(v.viewId, arr);
    }

    for (const [viewId, group] of byViewId) {
      if (group.length < 2) {
        continue;
      }
      const moduleIdsWithView = new Set(group.map((v) => v.moduleId));
      for (const view of group) {
        let parentModule = viewParentModule.get(view.moduleId);
        while (parentModule) {
          if (moduleIdsWithView.has(parentModule)) {
            if (
              !edges.some(
                (e) =>
                  e.kind === 'overridesView' &&
                  e.from === view.moduleId &&
                  e.to === parentModule,
              )
            ) {
              edges.push({
                from: view.moduleId,
                to: parentModule,
                kind: 'overridesView',
                evidence: [
                  {
                    file: view.provenance.file,
                    line: view.provenance.line,
                    detail: `view id ${viewId} overrides via controller extends`,
                  },
                ],
              });
            }
          }
          parentModule = viewParentModule.get(parentModule);
        }
      }
    }
  }

  edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return edges;
}

function resolveViewControllerSuperclassFqn(
  workspaceRoot: string,
  controllerFile: string,
  controllerFqn: string,
): string | undefined {
  let text: string;
  try {
    text = readFileSync(path.join(workspaceRoot, controllerFile), 'utf8');
  } catch {
    return undefined;
  }
  const parsed = parseJavaSource(text, controllerFile);
  if (!parsed.ok) {
    return undefined;
  }
  const ctx = buildCompilationUnitContext(parsed.cst);
  const simpleName = controllerFqn.split('.').pop() ?? controllerFqn;
  const classDecls = findNodesByName(parsed.cst, 'classDeclaration');
  for (const classDecl of classDecls) {
    const normal = firstChild(classDecl, 'normalClassDeclaration');
    const typeId = normal ? firstChild(normal, 'typeIdentifier') : undefined;
    const className = childTokens(typeId, 'Identifier')[0]?.image;
    if (className !== simpleName) {
      continue;
    }
    const extendsClause = normal ? firstChild(normal, 'classExtends') : undefined;
    if (!extendsClause) {
      return undefined;
    }
    const classType = firstChild(extendsClause, 'classType');
    if (!classType) {
      return undefined;
    }
    const extendsText = sliceSource(classType, text).replace(/\s+/g, ' ').trim();
    return resolveJavaTypeName(extendsText.split('<')[0]!.trim(), ctx);
  }
  return undefined;
}

export function detectConflicts(
  scan: ProjectScanResult,
  appClosures: Record<string, string[]>,
): ModuleConflict[] {
  const conflicts: ModuleConflict[] = [];

  for (const [appModuleId, closure] of Object.entries(appClosures)) {
    const closureSet = new Set(closure);

    const views = scan.views.filter((v) => v.viewId && closureSet.has(v.moduleId));
    groupConflicts(
      conflicts,
      appModuleId,
      'viewId',
      views.map((v) => ({
        symbol: v.viewId,
        moduleId: v.moduleId,
        evidence: [{ file: v.provenance.file, line: v.provenance.line, detail: v.viewId }],
      })),
    );

    const routes = scan.views.filter((v) => v.route && closureSet.has(v.moduleId));
    groupConflicts(
      conflicts,
      appModuleId,
      'route',
      routes.map((v) => ({
        symbol: v.route!,
        moduleId: v.moduleId,
        evidence: [{ file: v.provenance.file, line: v.provenance.line, detail: v.route! }],
      })),
    );

    const menuItems = scan.menuItems.filter((m) => {
      const modId = moduleIdForPath(m.provenance.file, scan.modules);
      return modId !== undefined && closureSet.has(modId);
    });
    groupConflicts(
      conflicts,
      appModuleId,
      'menuId',
      menuItems
        .filter((m) => m.itemId)
        .map((m) => ({
          symbol: m.itemId,
          moduleId: moduleIdForPath(m.provenance.file, scan.modules)!,
          evidence: [{ file: m.provenance.file, line: m.provenance.line, detail: m.itemId }],
        })),
    );

    const entities = scan.entities.filter((e) => closureSet.has(e.moduleId));
    groupConflicts(
      conflicts,
      appModuleId,
      'entityName',
      entities.map((e) => ({
        symbol: e.entityName,
        moduleId: e.moduleId,
        targetId: e.id,
        evidence: [{ file: e.provenance.file, line: e.provenance.line, detail: e.entityName }],
      })),
    );
  }

  conflicts.sort(
    (a, b) =>
      a.appModuleId.localeCompare(b.appModuleId) ||
      a.kind.localeCompare(b.kind) ||
      a.symbol.localeCompare(b.symbol),
  );
  return conflicts;
}

function groupConflicts(
  out: ModuleConflict[],
  appModuleId: string,
  kind: ModuleConflict['kind'],
  items: {
    symbol: string;
    moduleId: string;
    targetId?: string;
    evidence: ModuleEvidence[];
  }[],
): void {
  const bySymbol = new Map<string, typeof items>();
  for (const item of items) {
    const list = bySymbol.get(item.symbol) ?? [];
    list.push(item);
    bySymbol.set(item.symbol, list);
  }
  for (const [symbol, group] of bySymbol) {
    const moduleIds = new Set(group.map((g) => g.moduleId));
    if (moduleIds.size < 2) {
      continue;
    }
    out.push({
      appModuleId,
      kind,
      symbol,
      state: 'ambiguous',
      candidates: group
        .map((g) => ({
          moduleId: g.moduleId,
          targetId: g.targetId,
          evidence: g.evidence,
        }))
        .sort((a, b) => a.moduleId.localeCompare(b.moduleId)),
    });
  }
}

export function computeModuleCouplings(edges: ModuleMapEdge[]): ModuleCoupling[] {
  const map = new Map<string, ModuleCoupling>();

  for (const edge of edges) {
    if (edge.kind === 'gradleDependsOn' && edge.from === edge.to) {
      continue;
    }
    const key = `${edge.from}|${edge.to}`;
    let coupling = map.get(key);
    if (!coupling) {
      coupling = { from: edge.from, to: edge.to, countsByKind: {}, totalCount: 0, evidence: [] };
      map.set(key, coupling);
    }
    coupling.countsByKind[edge.kind] = (coupling.countsByKind[edge.kind] ?? 0) + 1;
    coupling.totalCount += 1;
    coupling.evidence.push(...edge.evidence);
  }

  const couplings = [...map.values()];
  for (const c of couplings) {
    c.evidence = dedupeEvidence(c.evidence).sort(
      (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.detail.localeCompare(b.detail),
    );
  }
  couplings.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return couplings;
}

export function detectBoundaryFindings(
  modules: ModuleMapModule[],
  builds: BuildMapEntry[],
  workspaceJavaSnippets: { moduleId: string; file: string; line: number; text: string }[],
): ModuleFinding[] {
  const findings: ModuleFinding[] = [];

  const bomByBuild = new Map(
    builds.filter((b) => b.bomVersion).map((b) => [b.id, b.bomVersion!]),
  );
  const distinctBoms = [...new Set(bomByBuild.values())];
  if (distinctBoms.length > 1) {
    const evidence: ModuleEvidence[] = dedupeEvidence(
      builds
        .filter((b) => b.bomVersion)
        .map((b) => ({
          file: normalizeWorkspaceRelativePath(b.buildFile ?? buildGradleFileForDir(b.dir)),
          line: b.bomVersionLine ?? 1,
          detail: `bomVersion=${b.bomVersion}`,
        })),
    ).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    findings.push({
      kind: 'mismatched-bom-version',
      message: `Included builds declare different bomVersion values: ${distinctBoms.join(', ')}`,
      evidence,
      relatedIds: builds.filter((b) => b.bomVersion).map((b) => b.id),
    });
  }

  const pluginByBuild = new Map(
    builds.filter((b) => b.jmixPluginVersion).map((b) => [b.id, b.jmixPluginVersion!]),
  );
  const distinctPlugins = [...new Set(pluginByBuild.values())];
  if (distinctPlugins.length > 1) {
    const evidence: ModuleEvidence[] = dedupeEvidence(
      builds
        .filter((b) => b.jmixPluginVersion)
        .map((b) => ({
          file: normalizeWorkspaceRelativePath(b.buildFile ?? buildGradleFileForDir(b.dir)),
          line: b.jmixPluginVersionLine ?? 1,
          detail: `io.jmix plugin version=${b.jmixPluginVersion}`,
        })),
    ).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    findings.push({
      kind: 'mismatched-jmix-plugin-version',
      message: `Included builds declare different Jmix plugin versions: ${distinctPlugins.join(', ')}`,
      evidence,
      relatedIds: builds.filter((b) => b.jmixPluginVersion).map((b) => b.id),
    });
  }

  const seenFlowUi = new Set<string>();
  for (const mod of modules) {
    if (mod.role !== 'core') {
      continue;
    }
    for (const snippet of workspaceJavaSnippets) {
      if (snippet.moduleId !== mod.id) {
        continue;
      }
      if (!/import\s+io\.jmix\.flowui[\w.]*/.test(snippet.text)) {
        continue;
      }
      const dedupeKey = `${snippet.moduleId}|${snippet.file}|${snippet.line}`;
      if (seenFlowUi.has(dedupeKey)) {
        continue;
      }
      seenFlowUi.add(dedupeKey);
      findings.push({
        kind: 'core-imports-flowui',
        message: `Core module ${mod.id} imports io.jmix.flowui.*`,
        evidence: [
          {
            file: snippet.file,
            line: snippet.line,
            detail: snippet.text.trim().slice(0, 120),
          },
        ],
        relatedIds: [mod.id],
      });
    }
  }

  findings.sort((a, b) => a.kind.localeCompare(b.kind));
  return findings;
}

export function mergeEdges(...groups: ModuleMapEdge[][]): ModuleMapEdge[] {
  const map = new Map<string, ModuleMapEdge>();
  for (const edges of groups) {
    for (const edge of edges) {
      const key = `${edge.kind}|${edge.from}|${edge.to}`;
      const existing = map.get(key);
      if (existing) {
        existing.evidence.push(...edge.evidence);
      } else {
        map.set(key, { ...edge, evidence: [...edge.evidence] });
      }
    }
  }
  const merged = [...map.values()];
  for (const e of merged) {
    e.evidence = dedupeEvidence(e.evidence).sort(
      (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.detail.localeCompare(b.detail),
    );
  }
  merged.sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
  return merged;
}

export function collectExternalAddons(
  modules: GradleModuleInfo[],
  parsedByModuleId: Map<string, ParsedModuleBuildFile>,
  coordinateToModuleId: Map<string, string>,
): {
  coordinate: string;
  group: string;
  artifact: string;
  evidence: ModuleEvidence[];
}[] {
  const externals = new Map<string, { coordinate: string; group: string; artifact: string; evidence: ModuleEvidence[] }>();

  const buildFileByModule = new Map(modules.map((m) => [m.id, m.buildFile ?? m.directory]));

  for (const [moduleId, parsed] of parsedByModuleId) {
  const buildFile = buildFileByModule.get(moduleId) ?? moduleId;
    for (const { coordinate, line } of parsed.coordinateDependencies) {
      if (!coordinate.includes('io.jmix')) {
        continue;
      }
      const parts = coordinate.split(':');
      if (parts.length < 2) {
        continue;
      }
      const key = `${parts[0]}:${parts[1]}`;
      if (coordinateToModuleId.has(key)) {
        continue;
      }
      const hit = externals.get(key);
      const evidence = {
        file: normalizeWorkspaceRelativePath(buildFile),
        line,
        detail: coordinate,
      };
      if (hit) {
        hit.evidence.push(evidence);
      } else {
        externals.set(key, {
          coordinate: key,
          group: parts[0]!,
          artifact: parts[1]!,
          evidence: [evidence],
        });
      }
    }
  }

  return [...externals.values()].sort((a, b) => a.coordinate.localeCompare(b.coordinate));
}