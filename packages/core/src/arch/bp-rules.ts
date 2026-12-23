import fs from 'node:fs';
import path from 'node:path';

import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import type { GradleModuleInfo, ProjectScanResult } from '../model/index.js';
import {
  isProductionMainSourcePath,
  normalizeWorkspaceRelativePath,
  TEST_MAIN_SOURCE_RE,
} from '../modules/module-paths.js';
import type { ModuleMapModule, ModuleMapResult } from '../modules/types.js';
import { collectArchitectureFacts } from './arch-facts.js';
import { buildOwnershipIndex } from './ownership-index.js';
import { packageMatchesGlob } from './package-glob.js';
import { ARCH_CONFIG_FILE_NAME } from './parse-arch-config.js';
import { validateDocsPath } from './path-validation.js';
import type {
  ArchitectureBpFinding,
  ArchitectureDiagnosticsResult,
  ArchitectureFacts,
  ArchitectureGraphEdge,
  ArchConfig,
  ArchSuppression,
  BpRuleId,
  BpSeverity,
  ParsedArchConfig,
  RunArchitectureDiagnosticsOptions,
} from './types.js';
import { BP_RULE_IDS } from './types.js';

const FLOW_UI_IMPORT_RE = /import\s+(?:static\s+)?io\.jmix\.flowui[\w.]*/;
const VAADIN_IMPORT_RE = /import\s+(?:static\s+)?com\.vaadin[\w.]*/;
const FLOWUI_STARTER_RE = /flowui-starter|jmix-flowui-starter/i;

function isBpRuleId(id: string): id is BpRuleId {
  return (BP_RULE_IDS as readonly string[]).includes(id);
}

function archModuleIdForGradle(
  gradleModuleId: string,
  archConfig: ArchConfig | undefined,
  moduleMap: ModuleMapResult,
): string | undefined {
  if (!archConfig) {
    return undefined;
  }
  const mod = moduleMap.modules.find((m) => m.id === `module:${gradleModuleId}`);
  if (!mod) {
    return undefined;
  }
  const dir = mod.directory.replace(/\\/g, '/').replace(/^\.\//, '');
  for (const [archId, entry] of Object.entries(archConfig.modules)) {
    const root = entry.root.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
    if (root === dir) {
      return archId;
    }
  }
  return undefined;
}

function resolveEnabledRules(
  configPresent: boolean,
  archConfig: ArchConfig | undefined,
  options?: RunArchitectureDiagnosticsOptions,
): Set<BpRuleId> {
  if (options?.enabledRules?.length) {
    const set = new Set<BpRuleId>();
    for (const id of options.enabledRules) {
      if (isBpRuleId(id)) {
        set.add(id);
      }
    }
    return set;
  }
  if (!configPresent && !options?.force) {
    return new Set();
  }
  if (archConfig?.rules?.enabledRules?.length) {
    const set = new Set<BpRuleId>();
    for (const id of archConfig.rules.enabledRules) {
      if (isBpRuleId(id)) {
        set.add(id);
      }
    }
    return set;
  }
  if (configPresent || archConfig?.preset || archConfig) {
    return new Set(BP_RULE_IDS);
  }
  return new Set();
}

function findingId(ruleId: BpRuleId, evidence: { file: string; line: number }[]): string {
  const head = evidence[0];
  return `bp:${ruleId}:${head?.file ?? 'none'}:${head?.line ?? 0}`;
}

function pushFinding(
  list: ArchitectureBpFinding[],
  partial: Omit<ArchitectureBpFinding, 'evidence'> & { evidence: ArchitectureBpFinding['evidence'] },
): void {
  list.push({
    ...partial,
    evidence: partial.evidence.map((ev) => ({
      file: normalizeWorkspaceRelativePath(ev.file),
      line: ev.line,
    })),
  });
}

function detectCycles(graph: ArchitectureGraphEdge[]): string[][] {
  const adj = new Map<string, string[]>();
  for (const edge of graph) {
    const list = adj.get(edge.from) ?? [];
    list.push(edge.to);
    adj.set(edge.from, list);
  }
  const cycles: string[][] = [];
  const visited = new Set<string>();
  const stack = new Set<string>();
  const path: string[] = [];

  const dfs = (node: string): void => {
    visited.add(node);
    stack.add(node);
    path.push(node);
    for (const next of adj.get(node) ?? []) {
      if (!visited.has(next)) {
        dfs(next);
      } else if (stack.has(next)) {
        const start = path.indexOf(next);
        if (start >= 0) {
          cycles.push([...path.slice(start), next]);
        }
      }
    }
    path.pop();
    stack.delete(node);
  };

  for (const node of adj.keys()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }
  return cycles;
}

export function suppressionScopeMatches(candidate: string, scope: string): boolean {
  const normalizedScope = scope.trim();
  if (!normalizedScope) {
    return false;
  }
  if (candidate === normalizedScope) {
    return true;
  }
  return (
    candidate.startsWith(`${normalizedScope}/`) || candidate.startsWith(`${normalizedScope}:`)
  );
}

function matchesSuppression(
  finding: ArchitectureBpFinding,
  suppression: ArchSuppression,
): boolean {
  if (suppression.rule !== finding.ruleId) {
    return false;
  }
  const scope = suppression.scope.trim();
  if (!scope) {
    return false;
  }
  if (finding.scope && suppressionScopeMatches(finding.scope, scope)) {
    return true;
  }
  for (const ev of finding.evidence) {
    if (suppressionScopeMatches(ev.file, scope)) {
      return true;
    }
  }
  return false;
}

function applySuppressions(
  findings: ArchitectureBpFinding[],
  suppressions: ArchSuppression[] | undefined,
): ArchitectureDiagnosticsResult {
  if (!suppressions?.length) {
    return { findings, suppressed: [] };
  }
  const active: ArchitectureBpFinding[] = [];
  const suppressed: ArchitectureBpFinding[] = [];
  for (const finding of findings) {
    const hit = suppressions.find((s) => matchesSuppression(finding, s));
    if (hit) {
      suppressed.push({ ...finding, suppressionReason: hit.reason });
    } else {
      active.push(finding);
    }
  }
  return { findings: active, suppressed };
}

function roleOf(gradleModuleId: string, moduleMap: ModuleMapResult, archConfig?: ArchConfig): string {
  const archId = archModuleIdForGradle(gradleModuleId, archConfig, moduleMap);
  if (archConfig && archId && archConfig.modules[archId]?.layer) {
    return archConfig.modules[archId]!.layer;
  }
  const mod = moduleMap.modules.find((m) => m.id === `module:${gradleModuleId}`);
  return mod?.role ?? 'unknown';
}

function mapName(gradleModuleId: string, moduleMap: ModuleMapResult): string {
  return moduleMap.modules.find((m) => m.id === `module:${gradleModuleId}`)?.name ?? gradleModuleId;
}

function runBp01(
  model: ProjectScanResult,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig,
  out: ArchitectureBpFinding[],
): void {
  const index = buildOwnershipIndex(model, moduleMap, archConfig);
  for (const amb of index.ambiguous) {
    pushFinding(out, {
      ruleId: 'BP-01',
      severity: 'warning',
      message: amb.message,
      scope: amb.node.packageName ?? amb.node.path,
      suggestedNextStep:
        'Narrow context packages/modules in jmix-navigator.yml so each node maps to a single context.',
      evidence: amb.node.path
        ? [{ file: amb.node.path, line: 1 }]
        : [{ file: archConfig.modules[Object.keys(archConfig.modules)[0]!]?.root ?? 'jmix-navigator.yml', line: 1 }],
    });
  }
}

function scanJavaImportsInModule(
  workspaceRoot: string,
  mod: ModuleMapModule,
  gradleModules: GradleModuleInfo[],
  ignoreRules: ReturnType<typeof loadCursorIgnoreRules> | undefined,
): { file: string; line: number; text: string }[] {
  const gradleMod = gradleModules.find((g) => g.id === mod.id.replace(/^module:/, ''));
  if (!gradleMod) {
    return [];
  }
  const hits: { file: string; line: number; text: string }[] = [];
  for (const javaFile of gradleMod.discoveredFiles.javaFiles) {
    const posix = javaFile.replace(/\\/g, '/');
    if (TEST_MAIN_SOURCE_RE.test(posix) || !isProductionMainSourcePath(posix)) {
      continue;
    }
    if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
      continue;
    }
    const abs = path.join(workspaceRoot, javaFile);
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      if (FLOW_UI_IMPORT_RE.test(line) || VAADIN_IMPORT_RE.test(line)) {
        hits.push({ file: javaFile, line: idx + 1, text: line });
      }
    });
  }
  return hits;
}

function runBp02(
  workspaceRoot: string,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig | undefined,
  gradleModules: GradleModuleInfo[],
  respectCursorIgnore: boolean,
  out: ArchitectureBpFinding[],
): void {
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;

  for (const modFinding of moduleMap.findings) {
    if (modFinding.kind === 'core-imports-flowui') {
      const ev = modFinding.evidence[0];
      if (ev) {
        pushFinding(out, {
          ruleId: 'BP-02',
          severity: 'error',
          message: modFinding.message,
          scope: modFinding.relatedIds?.[0],
          suggestedNextStep:
            'Remove Flow UI / Vaadin imports from headless core modules or move UI code to a flowui-layer module.',
          evidence: [{ file: ev.file, line: ev.line }],
        });
      }
    }
  }

  for (const mod of moduleMap.modules) {
    const gradleId = mod.id.replace(/^module:/, '');
    const layer = roleOf(gradleId, moduleMap, archConfig);
    if (layer !== 'core') {
      continue;
    }
    for (const hit of scanJavaImportsInModule(workspaceRoot, mod, gradleModules, ignoreRules)) {
      pushFinding(out, {
        ruleId: 'BP-02',
        severity: 'error',
        message: `Core-layer module ${mod.name} imports UI packages`,
        scope: gradleId,
        suggestedNextStep: 'Move UI-dependent code to a flowui module or drop UI dependencies from core.',
        evidence: [{ file: hit.file, line: hit.line }],
      });
    }
    const gradleMod = gradleModules.find((g) => g.id === gradleId);
    const buildFile = gradleMod?.buildFile ?? mod.directory;
    const buildPath = buildFile.endsWith('.gradle') || buildFile.endsWith('.kts')
      ? buildFile
      : `${mod.directory}/build.gradle`;
    const absBuild = path.join(workspaceRoot, buildPath);
    let buildText = '';
    try {
      buildText = fs.readFileSync(absBuild, 'utf8');
    } catch {
      continue;
    }
    if (FLOWUI_STARTER_RE.test(buildText)) {
      const line = lineOfPattern(buildText, FLOWUI_STARTER_RE);
      pushFinding(out, {
        ruleId: 'BP-02',
        severity: 'error',
        message: `Core-layer module ${mod.name} depends on flowui-starter`,
        scope: gradleId,
        suggestedNextStep: 'Remove flowui-starter from core Gradle dependencies; use a separate flowui artifact.',
        evidence: [{ file: normalizeWorkspaceRelativePath(buildPath), line }],
      });
    }
  }
}

function lineOfPattern(text: string, re: RegExp): number {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i] ?? '')) {
      return i + 1;
    }
  }
  return 1;
}

function runBp03(
  facts: ArchitectureFacts,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig | undefined,
  out: ArchitectureBpFinding[],
): void {
  for (const edge of facts.compileGraph) {
    const fromLayer = roleOf(edge.from, moduleMap, archConfig);
    const toLayer = roleOf(edge.to, moduleMap, archConfig);
    if (fromLayer === 'core' && (toLayer === 'flowui' || toLayer === 'integration')) {
      const ev = edge.evidence[0];
      pushFinding(out, {
        ruleId: 'BP-03',
        severity: 'error',
        message: `Core module ${mapName(edge.from, moduleMap)} must not compile-depend on ${toLayer} module ${mapName(edge.to, moduleMap)}`,
        scope: edge.from,
        suggestedNextStep:
          'Invert the dependency: flowui/integration should depend on core, not the reverse.',
        evidence: ev ? [{ file: ev.file, line: ev.line }] : [{ file: 'settings.gradle', line: 1 }],
      });
    }
  }
}

function runBp04(
  facts: ArchitectureFacts,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig | undefined,
  out: ArchitectureBpFinding[],
): void {
  const rules = archConfig?.rules?.forbiddenDependencies ?? [];
  for (const rule of rules) {
    const fromMods = resolveArchModulesToGradle(rule.from, archConfig!, moduleMap);
    const toMods = resolveArchModulesToGradle(rule.to, archConfig!, moduleMap);
    const severity: BpSeverity = rule.severity ?? 'warning';
    for (const from of fromMods) {
      for (const to of toMods) {
        const edge = facts.compileGraph.find((e) => e.from === from && e.to === to);
        if (edge) {
          const ev = edge.evidence[0];
          pushFinding(out, {
            ruleId: 'BP-04',
            severity,
            message: `Forbidden dependency ${rule.from} → ${rule.to} (Gradle ${from} → ${to})`,
            scope: from,
            suggestedNextStep: 'Remove or relocate the dependency to match jmix-navigator.yml forbiddenDependencies.',
            evidence: ev ? [{ file: ev.file, line: ev.line }] : [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
          });
        }
      }
    }
  }

  for (const edge of facts.compileGraph) {
    const fromLayer = roleOf(edge.from, moduleMap, archConfig);
    const toLayer = roleOf(edge.to, moduleMap, archConfig);
    if (fromLayer === 'core' && toLayer === 'integration') {
      const ev = edge.evidence[0];
      pushFinding(out, {
        ruleId: 'BP-04',
        severity: 'warning',
        message: `Core module ${mapName(edge.from, moduleMap)} depends on integration adapter ${mapName(edge.to, moduleMap)}`,
        scope: edge.from,
        suggestedNextStep: 'Core should expose ports; keep concrete adapters in integration modules invoked from the app.',
        evidence: ev ? [{ file: ev.file, line: ev.line }] : [{ file: 'settings.gradle', line: 1 }],
      });
    }
  }
}

function resolveArchModulesToGradle(
  archModuleId: string,
  archConfig: ArchConfig,
  moduleMap: ModuleMapResult,
): string[] {
  const entry = archConfig.modules[archModuleId];
  if (!entry) {
    return [];
  }
  const root = entry.root.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
  const hits: string[] = [];
  for (const mod of moduleMap.modules) {
    const dir = mod.directory.replace(/\\/g, '/').replace(/^\.\//, '');
    if (dir === root) {
      hits.push(mod.id.replace(/^module:/, ''));
    }
  }
  return hits;
}

function hasBusinessMarker(source: string): boolean {
  return (
    /@JmixEntity\b/.test(source) ||
    /@ViewController\b/.test(source) ||
    /@Service\b/.test(source)
  );
}

function runBp05(
  workspaceRoot: string,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig | undefined,
  gradleModules: GradleModuleInfo[],
  respectCursorIgnore: boolean,
  out: ArchitectureBpFinding[],
): void {
  const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  for (const mod of moduleMap.modules) {
    const gradleId = mod.id.replace(/^module:/, '');
    if (roleOf(gradleId, moduleMap, archConfig) !== 'starter') {
      continue;
    }
    const gradleMod = gradleModules.find((g) => g.id === gradleId);
    if (!gradleMod) {
      continue;
    }
    for (const javaFile of gradleMod.discoveredFiles.javaFiles) {
      if (TEST_MAIN_SOURCE_RE.test(javaFile.replace(/\\/g, '/'))) {
        continue;
      }
      if (ignoreRules && isPathIgnored(javaFile, ignoreRules)) {
        continue;
      }
      const source = fs.readFileSync(path.join(workspaceRoot, javaFile), 'utf8');
      if (!hasBusinessMarker(source)) {
        continue;
      }
      const line = lineOfPattern(source, /@JmixEntity|@ViewController|@Service/);
      pushFinding(out, {
        ruleId: 'BP-05',
        severity: 'warning',
        message: `Business artifact in starter module ${mod.name}`,
        scope: gradleId,
        suggestedNextStep: 'Keep starters thin: move @JmixEntity/@ViewController/@Service to functional modules.',
        evidence: [{ file: javaFile, line }],
      });
    }
  }

  for (const edge of moduleMap.edges) {
    if (edge.kind !== 'gradleDependsOn') {
      continue;
    }
    const from = edge.from.replace(/^module:/, '');
    const to = edge.to.replace(/^module:/, '');
    const toRole = roleOf(to, moduleMap, archConfig);
    const fromRole = roleOf(from, moduleMap, archConfig);
    if (toRole !== 'app' || fromRole === 'app') {
      continue;
    }
    const ev = edge.evidence[0];
    pushFinding(out, {
      ruleId: 'BP-05',
      severity: 'error',
      message: `Library/add-on ${mapName(from, moduleMap)} depends on runnable app ${mapName(to, moduleMap)}`,
      scope: from,
      suggestedNextStep: 'Apps should depend on add-ons, not the reverse — fix Gradle project references.',
      evidence: ev ? [{ file: ev.file, line: ev.line }] : [{ file: 'settings.gradle', line: 1 }],
    });
  }
}

function runBp06(facts: ArchitectureFacts, out: ArchitectureBpFinding[]): void {
  const graphs: { name: string; edges: ArchitectureGraphEdge[] }[] = [
    { name: 'compileGraph', edges: facts.compileGraph },
    { name: 'jmixModuleGraph', edges: facts.jmixModuleGraph },
    { name: 'packageImportGraph', edges: facts.packageImportGraph.filter((e) => e.to !== 'unknown') },
  ];
  for (const { name, edges } of graphs) {
    const cycles = detectCycles(edges);
    for (const cycle of cycles) {
      const from = cycle[0]!;
      const edge = edges.find((e) => e.from === from);
      const ev = edge?.evidence[0];
      pushFinding(out, {
        ruleId: 'BP-06',
        severity: 'error',
        message: `Cycle detected in ${name}: ${cycle.join(' → ')}`,
        scope: from,
        suggestedNextStep: 'Break the cycle by extracting shared code or inverting dependencies.',
        evidence: ev ? [{ file: ev.file, line: ev.line }] : [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
      });
    }
  }
}

function runBp07(model: ProjectScanResult, _archConfig: ArchConfig | undefined, out: ArchitectureBpFinding[]): void {
  const byKey = new Map<string, typeof model.liquibaseChangesets>();
  for (const cs of model.liquibaseChangesets) {
    const key = `${cs.author}|${cs.changesetId}`;
    const list = byKey.get(key) ?? [];
    list.push(cs);
    byKey.set(key, list);
  }
  for (const [key, group] of byKey) {
    const modules = new Set(group.map((g) => g.moduleId));
    if (modules.size < 2) {
      continue;
    }
    const cs = group[0]!;
    pushFinding(out, {
      ruleId: 'BP-07',
      severity: 'warning',
      message: `Duplicate Liquibase changeset identity across modules: ${key}`,
      scope: cs.file,
      suggestedNextStep: 'Keep each migration in a single owning module; reference includes instead of copying changesets.',
      evidence: group.map((g) => ({ file: g.file, line: g.line })),
    });
  }

}

function runBp08(
  model: ProjectScanResult,
  moduleMap: ModuleMapResult,
  archConfig: ArchConfig,
  out: ArchitectureBpFinding[],
): void {
  const index = buildOwnershipIndex(model, moduleMap, archConfig);
  const activeContexts = Object.entries(archConfig.contexts).filter(
    ([, ctx]) => (ctx.packages?.length ?? 0) > 0 || (ctx.modules?.length ?? 0) > 0,
  );
  if (activeContexts.length === 0) {
    return;
  }

  for (const assignment of index.assignments) {
    const { node, archModuleId, contextId } = assignment;
    if (!node.packageName || !archModuleId) {
      continue;
    }
    const ctx = contextId ? archConfig.contexts[contextId] : undefined;
    if (ctx?.packages?.length) {
      const ok = ctx.packages.some((glob) => packageMatchesGlob(node.packageName!, glob));
      if (!ok) {
        pushFinding(out, {
          ruleId: 'BP-08',
          severity: 'info',
          message: `Package ${node.packageName} is outside configured globs for context ${contextId}`,
          scope: node.packageName,
          suggestedNextStep: 'Adjust context package globs or relocate sources to match the configured contract.',
          evidence: node.path ? [{ file: node.path, line: 1 }] : [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
        });
      }
    }
  }

  for (const node of index.unassigned) {
    if (!node.packageName) {
      continue;
    }
    pushFinding(out, {
      ruleId: 'BP-08',
      severity: 'info',
      message: `No configured context owns package ${node.packageName}`,
      scope: node.packageName,
      suggestedNextStep: 'Assign the package to a context in jmix-navigator.yml or add a suppression with reason.',
      evidence: node.path ? [{ file: node.path, line: 1 }] : [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
    });
  }
}

function runBp09(
  facts: ArchitectureFacts,
  moduleMap: ModuleMapResult,
  out: ArchitectureBpFinding[],
): void {
  const byId = new Map<string, typeof facts.jmixModuleAnnotations>();
  for (const ann of facts.jmixModuleAnnotations) {
    const list = byId.get(ann.jmixModuleId) ?? [];
    list.push(ann);
    byId.set(ann.jmixModuleId, list);
  }
  for (const [id, list] of byId) {
    const modules = new Set(list.map((l) => l.gradleModuleId));
    if (modules.size < 2) {
      continue;
    }
    pushFinding(out, {
      ruleId: 'BP-09',
      severity: 'error',
      message: `Duplicate @JmixModule id "${id}" across Gradle modules`,
      scope: id,
      suggestedNextStep: 'Assign unique Jmix module ids per functional Gradle module.',
      evidence: list.map((l) => ({ file: l.file, line: l.line })),
    });
  }

  for (const finding of moduleMap.findings) {
    if (
      finding.kind === 'mismatched-bom-version' ||
      finding.kind === 'mismatched-jmix-plugin-version'
    ) {
      pushFinding(out, {
        ruleId: 'BP-09',
        severity: 'warning',
        message: finding.message,
        suggestedNextStep: 'Align Jmix BOM and Gradle plugin versions across included builds in the composite.',
        evidence: finding.evidence.map((e) => ({ file: e.file, line: e.line })),
        scope: finding.relatedIds?.join(','),
      });
    }
  }
}

function runBp10(
  workspaceRoot: string,
  archConfigResult: ParsedArchConfig | undefined,
  archConfig: ArchConfig | undefined,
  respectCursorIgnore: boolean,
  out: ArchitectureBpFinding[],
): void {
  const diagnostics = archConfigResult?.diagnostics ?? [];
  for (const d of diagnostics) {
    if (d.code === 'legacy-feature-groups-ignored') {
      continue;
    }
    pushFinding(out, {
      ruleId: 'BP-10',
      severity: d.code.startsWith('invalid') || d.code.includes('forbidden') ? 'error' : 'warning',
      message: d.message,
      scope: d.path,
      suggestedNextStep: 'Fix jmix-navigator.yml fields documented in docs/BEST-PRACTICES.md and re-run diagnostics.',
      evidence: [{ file: d.file, line: d.line ?? 1 }],
    });
  }

  if (!archConfig) {
    return;
  }
  for (const [contextId, ctx] of Object.entries(archConfig.contexts)) {
    for (const doc of ctx.docs ?? []) {
      const ignoreRules = respectCursorIgnore ? loadCursorIgnoreRules(workspaceRoot) : undefined;
      const validated = validateDocsPath(doc, ignoreRules);
      if (!validated.ok) {
        pushFinding(out, {
          ruleId: 'BP-10',
          severity: 'warning',
          message: `Context ${contextId} references missing or invalid doc path: ${doc}`,
          scope: doc,
          suggestedNextStep: 'Add the Markdown doc at the configured path or update contexts.*.docs.',
          evidence: [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
        });
        continue;
      }
      const abs = path.join(workspaceRoot, doc);
      if (respectCursorIgnore) {
        const rules = loadCursorIgnoreRules(workspaceRoot);
        if (rules && isPathIgnored(doc, rules)) {
          pushFinding(out, {
            ruleId: 'BP-10',
            severity: 'info',
            message: `Context doc ${doc} is excluded by .cursorignore`,
            scope: doc,
            suggestedNextStep: 'Remove the path from .cursorignore or pick a visible docs path.',
            evidence: [{ file: '.cursorignore', line: 1 }],
          });
        }
      }
      if (!fs.existsSync(abs)) {
        pushFinding(out, {
          ruleId: 'BP-10',
          severity: 'warning',
          message: `Context ${contextId} doc not found: ${doc}`,
          scope: doc,
          suggestedNextStep: 'Create the referenced documentation file or remove it from contexts.*.docs.',
          evidence: [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
        });
      }
    }
  }
}

export function runArchitectureDiagnostics(
  workspaceRoot: string,
  model: ProjectScanResult,
  moduleMap: ModuleMapResult,
  archConfigResult?: ParsedArchConfig,
  options?: RunArchitectureDiagnosticsOptions,
): ArchitectureDiagnosticsResult {
  const respectCursorIgnore = options?.respectCursorIgnore ?? true;
  const root = path.resolve(workspaceRoot);
  const configPath = path.join(root, ARCH_CONFIG_FILE_NAME);
  const configPresent = fs.existsSync(configPath);
  const archConfig = archConfigResult?.config;

  const enabled = resolveEnabledRules(configPresent, archConfig, options);
  if (enabled.size === 0) {
    return { findings: [], suppressed: [] };
  }

  const facts = collectArchitectureFacts({
    workspaceRoot: root,
    moduleMap,
    model,
    gradleModules: model.modules,
    options: { respectCursorIgnore },
  });

  const raw: ArchitectureBpFinding[] = [];

  if (enabled.has('BP-01') && archConfig) {
    runBp01(model, moduleMap, archConfig, raw);
  }
  if (enabled.has('BP-02')) {
    runBp02(root, moduleMap, archConfig, model.modules, respectCursorIgnore, raw);
  }
  if (enabled.has('BP-03')) {
    runBp03(facts, moduleMap, archConfig, raw);
  }
  if (enabled.has('BP-04') && archConfig) {
    runBp04(facts, moduleMap, archConfig, raw);
  }
  if (enabled.has('BP-05')) {
    runBp05(root, moduleMap, archConfig, model.modules, respectCursorIgnore, raw);
  }
  if (enabled.has('BP-06')) {
    runBp06(facts, raw);
  }
  if (enabled.has('BP-07')) {
    runBp07(model, archConfig, raw);
  }
  if (enabled.has('BP-08') && archConfig) {
    runBp08(model, moduleMap, archConfig, raw);
  }
  if (enabled.has('BP-09')) {
    runBp09(facts, moduleMap, raw);
  }
  if (enabled.has('BP-10')) {
    runBp10(root, archConfigResult, archConfig, respectCursorIgnore, raw);
  }

  const deduped = dedupeFindings(raw);
  deduped.sort(
    (a, b) =>
      a.ruleId.localeCompare(b.ruleId) ||
      (a.evidence[0]?.file ?? '').localeCompare(b.evidence[0]?.file ?? '') ||
      (a.evidence[0]?.line ?? 0) - (b.evidence[0]?.line ?? 0),
  );

  return applySuppressions(deduped, archConfig?.rules?.suppressions);
}

function dedupeFindings(findings: ArchitectureBpFinding[]): ArchitectureBpFinding[] {
  const seen = new Set<string>();
  const out: ArchitectureBpFinding[] = [];
  for (const f of findings) {
    const key = `${f.ruleId}|${findingId(f.ruleId, f.evidence)}|${f.message}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(f);
  }
  return out;
}

export function isArchitectureDiagnosticsOptedIn(
  workspaceRoot: string,
  options?: { enabledRules?: string[] },
): boolean {
  if (options?.enabledRules?.length) {
    return true;
  }
  return fs.existsSync(path.join(path.resolve(workspaceRoot), ARCH_CONFIG_FILE_NAME));
}