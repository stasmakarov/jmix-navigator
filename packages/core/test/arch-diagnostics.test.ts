import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  analyzeModuleMap,
  collectArchitectureFacts,
  runArchitectureDiagnostics,
  runDiagnostics,
  scanProject,
  readArchConfigFromWorkspace,
} from '../src/index.js';
import { loadDescriptorParseCache } from '../src/scanner/view/link-views.js';
import { readTextFileOrNull } from '../src/discovery/read-text.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const MM3A_ROOT = path.join(FIXTURES, 'jmix-multimodule-3a');
const SINGLE_ROOT = path.join(FIXTURES, 'jmix-project-props-mini');

function assertPosixRepoRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
  expect(file).not.toMatch(/^\//);
}

function copyMm3aWorkspace(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-diag-'));
  cpSync(MM3A_ROOT, dir, { recursive: true });
  return dir;
}

function assertFindingsPosix(result: { findings: { evidence: { file: string }[] }[]; suppressed: { evidence: { file: string }[] }[] }) {
  for (const bucket of [result.findings, result.suppressed]) {
    for (const f of bucket) {
      for (const ev of f.evidence) {
        assertPosixRepoRelative(ev.file);
      }
    }
  }
}

describe('architecture diagnostics — opt-in', () => {
  it('returns zero BP violations for single-module app without jmix-navigator.yml', async () => {
    const scan = await scanProject(SINGLE_ROOT);
    const moduleMap = await analyzeModuleMap(SINGLE_ROOT);
    const result = runArchitectureDiagnostics(SINGLE_ROOT, scan, moduleMap);
    expect(result.findings).toHaveLength(0);
    expect(result.suppressed).toHaveLength(0);
  });

  it('runDiagnostics stays MVP-clean without includeArchitecture', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const { parseByPath } = await loadDescriptorParseCache(MM3A_ROOT, scan.modules, (abs) =>
      readTextFileOrNull(abs),
    );
    const output: { architectureOutput?: unknown } = {};
    const diags = runDiagnostics({
      scan,
      viewParseByPath: parseByPath,
      includeArchitecture: false,
      workspaceRoot: MM3A_ROOT,
      moduleMap: await analyzeModuleMap(MM3A_ROOT),
      architectureOutput: output as never,
    });
    expect(diags.length).toBeGreaterThan(0);
    expect(output).toEqual({});
  });
});

describe('architecture facts & BP rules — jmix-multimodule-3a', () => {
  it('extracts JmixModule annotations and three dependency graphs', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const facts = collectArchitectureFacts({
      workspaceRoot: MM3A_ROOT,
      moduleMap,
      model: scan,
    });

    expect(facts.jmixModuleAnnotations.length).toBeGreaterThanOrEqual(2);
    expect(facts.jmixModuleAnnotations.some((a) => a.jmixModuleId === 'com.mm3a.addon.core')).toBe(
      true,
    );

    expect(facts.compileGraph.length).toBeGreaterThan(0);
    expect(facts.jmixModuleGraph.length).toBeGreaterThan(0);
    expect(
      facts.packageImportGraph.some((e) => e.from !== e.to && e.resolution === 'resolved'),
    ).toBe(true);

    for (const graph of [facts.compileGraph, facts.jmixModuleGraph]) {
      for (const edge of graph) {
        for (const ev of edge.evidence) {
          assertPosixRepoRelative(ev.file);
        }
      }
    }
  });

  it('reports BP-02/BP-09 and forbidden dependency BP-04 on configured workspace', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const archConfig = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    const result = runArchitectureDiagnostics(MM3A_ROOT, scan, moduleMap, archConfig);
    assertFindingsPosix(result);

    const ruleIds = new Set(result.findings.map((f) => f.ruleId));
    expect(ruleIds.has('BP-02')).toBe(true);
    expect(ruleIds.has('BP-09')).toBe(true);

    const flowLeak = result.findings.find(
      (f) =>
        f.ruleId === 'BP-02' &&
        f.evidence.some((e) => e.file.endsWith('CoreFlowUiLeak.java')),
    );
    expect(flowLeak).toBeDefined();
    expect(flowLeak!.severity).toBe('error');
    expect(flowLeak!.suggestedNextStep.length).toBeGreaterThan(10);
  });

  it('honors suppressions with reason', async () => {
    const dir = copyMm3aWorkspace();
  try {
    const leakPath =
      'mm3-app-primary/app-core/src/main/java/com/mm3a/primary/layer/CoreFlowUiLeak.java';
    const yamlPath = path.join(dir, 'jmix-navigator.yml');
    writeFileSync(
      yamlPath,
      `schemaVersion: 1
preset: jmix-core-flowui-v1
modules:
  addon-core:
    root: mm3-addon/addon-core
    layer: core
  addon-flowui:
    root: mm3-addon/addon-flowui
    layer: flowui
  primary-core:
    root: mm3-app-primary/app-core
    layer: core
  primary-app:
    root: mm3-app-primary/app
    layer: app
  secondary-app:
    root: app-secondary
    layer: app
contexts:
  shared-catalog:
    modules: [addon-core, addon-flowui, primary-core]
    packages: [com.mm3a.**]
rules:
  suppressions:
    - rule: BP-02
      scope: ${leakPath}
      reason: legacy baseline
`,
    );
    const scan = await scanProject(dir);
    const moduleMap = await analyzeModuleMap(dir);
    const archConfig = readArchConfigFromWorkspace(dir, { moduleMap });
    const result = runArchitectureDiagnostics(dir, scan, moduleMap, archConfig);

    expect(
      result.findings.some(
        (f) => f.ruleId === 'BP-02' && f.evidence.some((e) => e.file.endsWith('CoreFlowUiLeak.java')),
      ),
    ).toBe(false);
    const suppressed = result.suppressed.find(
      (f) => f.ruleId === 'BP-02' && f.suppressionReason === 'legacy baseline',
    );
    expect(suppressed).toBeDefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  });

  it('excludes .cursorignore paths from BP-02 evidence', async () => {
    const dir = copyMm3aWorkspace();
    try {
      writeFileSync(path.join(dir, '.cursorignore'), '**/CoreFlowUiLeak.java\n');
      const scan = await scanProject(dir);
      const moduleMap = await analyzeModuleMap(dir, { respectCursorIgnore: true });
      const archConfig = readArchConfigFromWorkspace(dir, { moduleMap, respectCursorIgnore: true });
      const result = runArchitectureDiagnostics(dir, scan, moduleMap, archConfig, {
        respectCursorIgnore: true,
      });

      expect(
        result.findings.some(
          (f) =>
            f.ruleId === 'BP-02' &&
            f.evidence.some((e) => e.file.endsWith('CoreFlowUiLeak.java')),
        ),
      ).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports configured forbiddenDependencies as BP-04', async () => {
    const dir = copyMm3aWorkspace();
    try {
      const coreGradle = path.join(dir, 'mm3-addon/addon-core/build.gradle');
      writeFileSync(
        coreGradle,
        `${readFileSync(coreGradle, 'utf8')}\ndependencies {\n    implementation project(':addon-flowui')\n}\n`,
      );
      const scan = await scanProject(dir);
      const moduleMap = await analyzeModuleMap(dir);
      const archConfig = readArchConfigFromWorkspace(dir, { moduleMap });
      const result = runArchitectureDiagnostics(dir, scan, moduleMap, archConfig);
      expect(result.findings.some((f) => f.ruleId === 'BP-04')).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects compile graph cycle (BP-06) in synthetic workspace', async () => {
    const parent = mkdtempSync(path.join(os.tmpdir(), 'jn-arch-cycle-'));
    const root = path.join(parent, 'cycle');
    mkdirSync(path.join(root, 'mod-a/src/main/java'), { recursive: true });
    mkdirSync(path.join(root, 'mod-b/src/main/java'), { recursive: true });
    writeFileSync(
      path.join(root, 'settings.gradle'),
      "rootProject.name = 'cycle'\ninclude 'mod-a', 'mod-b'\n",
    );
    writeFileSync(
      path.join(root, 'mod-a/build.gradle'),
      `dependencies { implementation project(':mod-b') }\n`,
    );
    writeFileSync(
      path.join(root, 'mod-b/build.gradle'),
      `dependencies { implementation project(':mod-a') }\n`,
    );
    writeFileSync(path.join(root, 'mod-a/src/main/java/Placeholder.java'), 'class Placeholder {}\n');
    writeFileSync(path.join(root, 'mod-b/src/main/java/Placeholder.java'), 'class Placeholder {}\n');
    writeFileSync(
      path.join(root, 'jmix-navigator.yml'),
      `schemaVersion: 1
modules:
  a:
    root: mod-a
    layer: core
  b:
    root: mod-b
    layer: core
contexts: {}
rules: {}
`,
    );

    try {
      const scan = await scanProject(root);
      const moduleMap = await analyzeModuleMap(root);
      const archConfig = readArchConfigFromWorkspace(root, { moduleMap });
      const result = runArchitectureDiagnostics(root, scan, moduleMap, archConfig);
      expect(result.findings.some((f) => f.ruleId === 'BP-06')).toBe(true);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  it('reads AutoConfiguration.imports as starter activation fact', async () => {
    const dir = copyMm3aWorkspace();
    try {
      const importsRel =
        'mm3-addon/addon-core/src/main/resources/META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports';
      mkdirSync(path.dirname(path.join(dir, importsRel)), { recursive: true });
      writeFileSync(
        path.join(dir, importsRel),
        'com.mm3a.addon.autoconfigure.Mm3aAddonAutoConfiguration\n',
      );
      const scan = await scanProject(dir);
      const moduleMap = await analyzeModuleMap(dir);
      const facts = collectArchitectureFacts({ workspaceRoot: dir, moduleMap, model: scan });
      expect(
        facts.starterActivations.some(
          (s) => s.kind === 'auto-configuration-imports' && s.target.includes('Mm3aAddonAutoConfiguration'),
        ),
      ).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('wires includeArchitecture into runDiagnostics when jmix-navigator.yml exists', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const archConfig = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    const { parseByPath } = await loadDescriptorParseCache(MM3A_ROOT, scan.modules, (abs) =>
      readTextFileOrNull(abs),
    );
    const architectureOutput = { findings: [], suppressed: [] };
    runDiagnostics({
      scan,
      viewParseByPath: parseByPath,
      includeArchitecture: true,
      workspaceRoot: MM3A_ROOT,
      moduleMap,
      archConfigResult: archConfig,
      architectureOutput: architectureOutput as never,
    });
    expect(architectureOutput.findings.length).toBeGreaterThan(0);
  });
});