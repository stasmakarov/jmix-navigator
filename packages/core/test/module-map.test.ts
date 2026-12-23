import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  analyzeModuleMap,
  isPathIgnored,
  loadCursorIgnoreRules,
  parseCursorIgnoreContent,
  renderModuleMapMermaid,
  type ModuleEdgeKind,
  type ModuleMapEdge,
  type ModuleMapResult,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const MM3A_ROOT = path.join(FIXTURES, 'jmix-multimodule-3a');

function assertPosixRepoRelative(file: string) {
  expect(file).not.toMatch(/\\/);
  expect(path.isAbsolute(file)).toBe(false);
  expect(file).not.toMatch(/^\//);
}

function copyMm3aWorkspace(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-mm3a-copy-'));
  cpSync(MM3A_ROOT, dir, { recursive: true });
  return dir;
}

function isIgnoredSharedCatalogBaseView(file: string): boolean {
  return file.replace(/\\/g, '/').endsWith('/SharedCatalogListView.java');
}

function allModuleMapEvidenceFiles(map: ModuleMapResult): string[] {
  const files: string[] = [];
  const push = (evidence: { file: string }[]) => {
    for (const ev of evidence) {
      files.push(ev.file.replace(/\\/g, '/'));
    }
  };
  for (const edge of map.edges) {
    push(edge.evidence);
  }
  for (const coupling of map.couplings) {
    push(coupling.evidence);
  }
  for (const conflict of map.conflicts) {
    for (const cand of conflict.candidates) {
      push(cand.evidence);
    }
  }
  for (const finding of map.findings) {
    push(finding.evidence);
  }
  for (const addon of map.externalAddons) {
    push(addon.evidence);
  }
  return files;
}

function edgeKinds(map: ModuleMapEdge[], from: string, to: string): Set<ModuleEdgeKind> {
  return new Set(
    map.filter((e) => e.from === from && e.to === to).map((e) => e.kind),
  );
}

describe('analyzeModuleMap — jmix-multimodule-3a (ROADMAP 3a / DESIGN §11)', () => {
  it('returns schema version, builds, modules with roles, and POSIX-only paths', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);

    expect(map.schemaVersion).toBeTruthy();
    expect(map.builds.length).toBeGreaterThanOrEqual(3);
    for (const b of map.builds) {
      assertPosixRepoRelative(b.dir === '.' ? 'settings.gradle' : b.dir);
    }
    for (const m of map.modules) {
      assertPosixRepoRelative(m.directory);
      for (const e of map.edges) {
        for (const ev of e.evidence) {
          assertPosixRepoRelative(ev.file);
        }
      }
    }

    const roles = new Map(map.modules.map((m) => [m.name, m.role]));
    expect(roles.get('mm3-app-primary-app')).toBe('app');
    expect(roles.get('app-secondary')).toBe('app');
    expect(roles.get('mm3-addon-addon-core')).toBe('core');
    expect(roles.get('mm3-addon-addon-flowui')).toBe('flowui');
  });

  it('typed edges with evidence: gradle, composite GAV, jmixDependsOn, replacesEntity, implements, listensTo, menuToView, overridesView', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);

    expect(
      edgeKinds(map.edges, 'module:mm3-app-primary-app', 'module:mm3-addon-addon-flowui').has(
        'gradleDependsOn',
      ),
    ).toBe(true);

    expect(
      edgeKinds(map.edges, 'module:mm3-app-primary-app-core', 'module:mm3-addon-addon-core').has(
        'jmixDependsOn',
      ),
    ).toBe(true);

    expect(
      edgeKinds(map.edges, 'module:mm3-app-primary-app-core', 'module:mm3-addon-addon-core').has(
        'replacesEntity',
      ),
    ).toBe(true);

    expect(
      edgeKinds(map.edges, 'module:mm3-addon-addon-flowui', 'module:mm3-addon-addon-core').has(
        'implements',
      ),
    ).toBe(true);

    expect(
      map.edges.some(
        (e) =>
          e.kind === 'listensTo' &&
          e.from === 'module:mm3-app-primary-app-core' &&
          e.to === 'module:mm3-addon-addon-core',
      ),
    ).toBe(true);

    expect(map.edges.some((e) => e.kind === 'menuToView')).toBe(true);
    expect(map.edges.some((e) => e.kind === 'overridesView')).toBe(true);

    for (const edge of map.edges) {
      expect(edge.evidence.length).toBeGreaterThan(0);
      for (const ev of edge.evidence) {
        expect(ev.line).toBeGreaterThanOrEqual(1);
        expect(ev.detail.length).toBeGreaterThan(0);
      }
    }
  });

  it('viewId conflict without verdict inside app-primary closure; not across app-secondary', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const primaryApp = 'module:mm3-app-primary-app';
    const viewConflicts = map.conflicts.filter(
      (c) => c.kind === 'viewId' && c.symbol === 'mm3a.Catalog.list',
    );
    expect(viewConflicts).toHaveLength(1);
    expect(viewConflicts[0]!.appModuleId).toBe(primaryApp);
    expect(viewConflicts[0]!.state).toBe('ambiguous');
    expect(viewConflicts[0]!.candidates.length).toBeGreaterThanOrEqual(3);
    expect(viewConflicts[0]!.candidates.every((c) => c.targetId === undefined)).toBe(true);

    const secondaryConflicts = map.conflicts.filter(
      (c) => c.appModuleId === 'module:app-secondary' && c.kind === 'viewId',
    );
    expect(secondaryConflicts.some((c) => c.symbol === 'mm3a.Catalog.list')).toBe(false);
  });

  it('menuId conflict inside primary closure', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const menu = map.conflicts.find(
      (c) => c.kind === 'menuId' && c.symbol === 'mm3a-catalog',
    );
    expect(menu?.state).toBe('ambiguous');
    expect(menu?.candidates.length).toBeGreaterThanOrEqual(2);
  });

  it('boundary findings: mismatched BOM and core-imports-flowui with line evidence', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    expect(map.findings.some((f) => f.kind === 'mismatched-bom-version')).toBe(true);

    const flowUi = map.findings.filter((f) => f.kind === 'core-imports-flowui');
    expect(flowUi.length).toBeGreaterThan(0);
    const leak = flowUi.find((f) =>
      f.evidence.some((e) => e.file.includes('CoreFlowUiLeak.java')),
    );
    expect(leak).toBeDefined();
    expect(leak!.evidence[0]!.line).toBeGreaterThanOrEqual(1);
  });

  it('appClosure is Gradle transitive closure per app module', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const primaryClosure = map.appClosures['module:mm3-app-primary-app'];
    expect(primaryClosure).toContain('module:mm3-app-primary-app');
    expect(primaryClosure).toContain('module:mm3-addon-addon-flowui');
    expect(primaryClosure).not.toContain('module:app-secondary');
  });

  it('ModuleCoupling aggregates edge counts; Mermaid is deterministic', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const totalEdgeCount = map.edges.length;
    const couplingSum = map.couplings.reduce((n, c) => n + c.totalCount, 0);
    expect(couplingSum).toBeGreaterThanOrEqual(totalEdgeCount);

    const input = { builds: map.builds, modules: map.modules, couplings: map.couplings };
    const a = renderModuleMapMermaid(input);
    const b = renderModuleMapMermaid(input);
    expect(a).toBe(b);
    expect(a.startsWith('flowchart BT')).toBe(true);

    for (const c of map.couplings) {
      const labelKinds = Object.keys(c.countsByKind).sort().join(',');
      expect(c.totalCount).toBeGreaterThan(0);
      expect(labelKinds.length).toBeGreaterThan(0);
    }
  });
});

describe('module map source hygiene', () => {
  it('excludes src/test from production edge extraction', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    for (const edge of map.edges) {
      for (const ev of edge.evidence) {
        expect(ev.file).not.toMatch(/\/src\/test\//i);
      }
    }
  });

  it('respects .cursorignore when respectCursorIgnore is true', async () => {
    const ignoreFile = path.join(MM3A_ROOT, '.cursorignore');
    const ignoredJava = path.join(
      MM3A_ROOT,
      'mm3-app-primary/app-core/src/main/java/com/mm3a/primary/layer/IgnoredLeak.java',
    );
    writeFileSync(ignoreFile, '**/IgnoredLeak.java\n', 'utf8');
    writeFileSync(
      ignoredJava,
      `package com.mm3a.primary.layer;
import io.jmix.flowui.view.StandardListView;
public class IgnoredLeak extends StandardListView { }
`,
      'utf8',
    );
    try {
      const withIgnore = await analyzeModuleMap(MM3A_ROOT, { respectCursorIgnore: true });
      const without = await analyzeModuleMap(MM3A_ROOT, { respectCursorIgnore: false });
      const ignoredFindings = withIgnore.findings.filter((f) =>
        f.evidence.some((e) => e.file.includes('IgnoredLeak.java')),
      );
      const directFindings = without.findings.filter((f) =>
        f.evidence.some((e) => e.file.includes('IgnoredLeak.java')),
      );
      expect(ignoredFindings.length).toBe(0);
      expect(directFindings.length).toBeGreaterThan(0);
    } finally {
      try {
        await import('node:fs/promises').then(async (fs) => {
          await fs.unlink(ignoreFile);
          await fs.unlink(ignoredJava);
        });
      } catch {
        // ignore
      }
    }
  });

  it('strips ignored SharedCatalogListView.java and menu.xml from all evidence and scan-derived edges', async () => {
    const workspace = copyMm3aWorkspace();
    const ignorePatterns = '**/SharedCatalogListView.java\n**/menu.xml\n';
    writeFileSync(path.join(workspace, '.cursorignore'), ignorePatterns, 'utf8');
    try {
      const withIgnore = await analyzeModuleMap(workspace, { respectCursorIgnore: true });
      const without = await analyzeModuleMap(workspace, { respectCursorIgnore: false });

      const ignoredFiles = allModuleMapEvidenceFiles(withIgnore);
      expect(ignoredFiles.some(isIgnoredSharedCatalogBaseView)).toBe(false);
      expect(ignoredFiles.some((f) => f.endsWith('menu.xml'))).toBe(false);

      const fullFiles = allModuleMapEvidenceFiles(without);
      expect(fullFiles.some(isIgnoredSharedCatalogBaseView)).toBe(true);

      const menuEdgesIgnored = withIgnore.edges.filter((e) => e.kind === 'menuToView');
      const menuEdgesFull = without.edges.filter((e) => e.kind === 'menuToView');
      expect(menuEdgesIgnored.length).toBeLessThan(menuEdgesFull.length);

      const menuConflictsIgnored = withIgnore.conflicts.filter((c) => c.kind === 'menuId');
      const menuConflictsFull = without.conflicts.filter((c) => c.kind === 'menuId');
      expect(
        menuConflictsIgnored.flatMap((c) => c.candidates).every((cand) =>
          cand.evidence.every((ev) => !ev.file.endsWith('menu.xml')),
        ),
      ).toBe(true);
      expect(menuConflictsFull.some((c) =>
        c.candidates.some((cand) => cand.evidence.some((ev) => ev.file.endsWith('menu.xml'))),
      )).toBe(true);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it('parseCursorIgnoreContent and isPathIgnored match gitignore-style rules', () => {
    const rules = parseCursorIgnoreContent('**/secret/**\n!important.txt\n');
    expect(isPathIgnored('foo/secret/bar.java', rules)).toBe(true);
    expect(loadCursorIgnoreRules(path.join(FIXTURES, 'non-jmix'))).toBeUndefined();
  });
});

describe('module map review regressions (PR #41)', () => {
  it('scopes menuToView to appClosure (no spurious edges to app-secondary)', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const secondary = 'module:app-secondary';
    const spurious = map.edges.filter(
      (e) =>
        e.kind === 'menuToView' &&
        e.to === secondary &&
        (e.from === 'module:mm3-addon-addon-flowui' || e.from === 'module:mm3-app-primary-app'),
    );
    expect(spurious).toHaveLength(0);
  });

  it('records exact Gradle dependency line numbers (> 1) in gradleDependsOn evidence', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const gav = map.edges.find(
      (e) =>
        e.kind === 'gradleDependsOn' &&
        e.from === 'module:mm3-app-primary-app' &&
        e.to === 'module:mm3-addon-addon-flowui',
    );
    expect(gav).toBeDefined();
    const ev = gav!.evidence.find((e) => e.detail.includes('com.mm3a.addon:mm3-addon-flowui'));
    expect(ev?.line).toBeGreaterThan(1);
    expect(ev?.file).toBe('mm3-app-primary/app/build.gradle');

    const proj = map.edges.find(
      (e) =>
        e.kind === 'gradleDependsOn' &&
        e.from === 'module:mm3-app-primary-app' &&
        e.to === 'module:mm3-app-primary-app-core',
    );
    expect(proj?.evidence.some((e) => e.line > 1 && e.detail.includes("project(':app-core')"))).toBe(
      true,
    );
  });

  it('root build uses dir "." and never leading slash on evidence paths', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const rootBuild = map.builds.find((b) => b.dir === '.');
    expect(rootBuild).toBeDefined();
    for (const f of map.findings) {
      for (const ev of f.evidence) {
        assertPosixRepoRelative(ev.file);
      }
    }
    for (const e of map.edges) {
      for (const ev of e.evidence) {
        assertPosixRepoRelative(ev.file);
      }
    }
  });

  it('flags mismatched bomVersion and Jmix plugin version with exact line evidence', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const bom = map.findings.find((f) => f.kind === 'mismatched-bom-version');
    expect(bom).toBeDefined();
    const addonBom = bom!.evidence.find((e) => e.file === 'mm3-addon/build.gradle');
    const primaryBom = bom!.evidence.find((e) => e.file === 'mm3-app-primary/build.gradle');
    expect(addonBom?.line).toBeGreaterThan(1);
    expect(primaryBom?.line).toBeGreaterThan(1);

    const plugin = map.findings.find((f) => f.kind === 'mismatched-jmix-plugin-version');
    expect(plugin).toBeDefined();
    expect(plugin!.evidence.some((e) => e.file === 'mm3-addon/build.gradle' && e.line === 2)).toBe(
      true,
    );
    expect(
      plugin!.evidence.some((e) => e.file === 'mm3-app-primary/build.gradle' && e.line === 2),
    ).toBe(true);
  });

  it('deduplicates identical evidence lines on the same edge', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    const entityExt = map.edges.find(
      (e) =>
        e.kind === 'extends' &&
        e.from === 'module:mm3-app-primary-app-core' &&
        e.to === 'module:mm3-addon-addon-core',
    );
    expect(entityExt).toBeDefined();
    const keys = entityExt!.evidence.map((e) => `${e.file}:${e.line}:${e.detail}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('detectBoundaryFindings — plugin version', () => {
  it('reports mismatched-jmix-plugin-version when bomVersion matches but plugin differs', async () => {
    const { detectBoundaryFindings } = await import('../src/modules/analyze-modules.js');
    const builds = [
      {
        id: 'build:a',
        dir: 'build-a',
        bomVersion: '3.0.2',
        jmixPluginVersion: '3.0.2',
        buildFile: 'build-a/build.gradle',
        bomVersionLine: 11,
        jmixPluginVersionLine: 2,
        subprojects: [],
      },
      {
        id: 'build:b',
        dir: 'build-b',
        bomVersion: '3.0.2',
        jmixPluginVersion: '3.0.5',
        buildFile: 'build-b/build.gradle',
        bomVersionLine: 11,
        jmixPluginVersionLine: 3,
        subprojects: [],
      },
    ];
    const findings = detectBoundaryFindings([], builds, []);
    expect(findings.some((f) => f.kind === 'mismatched-jmix-plugin-version')).toBe(true);
    expect(findings.some((f) => f.kind === 'mismatched-bom-version')).toBe(false);
    const pluginFinding = findings.find((f) => f.kind === 'mismatched-jmix-plugin-version');
    expect(pluginFinding!.evidence.some((e) => e.line === 3 && e.file === 'build-b/build.gradle')).toBe(
      true,
    );
  });
});

describe('build metadata coordinate substitution', () => {
  it('maps archivesName + group across includeBuild (no Gradle execution)', async () => {
    const map = await analyzeModuleMap(MM3A_ROOT);
    expect(
      map.edges.some(
        (e) =>
          e.kind === 'gradleDependsOn' &&
          e.from === 'module:mm3-app-primary-app' &&
          e.to === 'module:mm3-addon-addon-flowui' &&
          e.evidence.some((ev) => ev.detail.includes('com.mm3a.addon:mm3-addon-flowui')),
      ),
    ).toBe(true);
  });
});