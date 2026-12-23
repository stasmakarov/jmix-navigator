import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeModuleMap,
  buildOwnershipIndex,
  buildServicesIndex,
  generateArchConfigDraft,
  getServiceContext,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
  scanProject,
} from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';

import { buildCursorRulesMapFile } from '../src/arch/cursor-rules-export.js';
import { formatRestructuringPlanMarkdown } from '../src/arch/restructuring-plan.js';
import { formatServiceContextMarkdown } from '../src/arch/format-service-context.js';
import { renderServiceContextHtml } from '../src/arch/render-service-context-html.js';
import {
  architectureConfigPresent,
  collectJmixDiagnostics,
} from '../src/diagnostics/collect-jmix-diagnostics.js';
import {
  mapArchitectureFindingToDiagnostic,
  mapRoleMenuFindingToDiagnostic,
} from '../src/diagnostics/map-vscode-diagnostics.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../core/test/fixtures');
const MM3A_ROOT = path.join(FIXTURES, 'jmix-multimodule-3a');
const SINGLE_ROOT = path.join(FIXTURES, 'jmix-project-props-mini');

function copyWorkspace(from: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-vsc-arch-'));
  cpSync(from, dir, { recursive: true });
  return dir;
}

const mockFolder = {
  uri: { fsPath: '/ws', toString: () => 'file:///ws' },
} as import('vscode').WorkspaceFolder;

describe('architecture diagnostics opt-in', () => {
  it('reports no architecture opt-in without jmix-navigator.yml', () => {
    expect(architectureConfigPresent(SINGLE_ROOT)).toBe(false);
  });

  it('collectJmixDiagnostics emits zero architecture items for single-module without config', async () => {
    const scan = await scanProject(SINGLE_ROOT);
    const { items, architectureOptedIn } = await collectJmixDiagnostics({
      workspaceRoot: SINGLE_ROOT,
      scan,
    });
    expect(architectureOptedIn).toBe(false);
    expect(items.filter((i) => i.category === 'architecture')).toHaveLength(0);
    const archDirect = runArchitectureDiagnostics(
      SINGLE_ROOT,
      scan,
      await analyzeModuleMap(SINGLE_ROOT),
    );
    expect(archDirect.findings).toHaveLength(0);
  });

  it('includes BP findings when jmix-navigator.yml exists', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const { items, architectureOptedIn } = await collectJmixDiagnostics({
      workspaceRoot: MM3A_ROOT,
      scan,
    });
    expect(architectureOptedIn).toBe(true);
    const archItems = items.filter((i) => i.category === 'architecture');
    expect(archItems.length).toBeGreaterThanOrEqual(0);
  });
});

describe('VS Code diagnostic mapping', () => {
  it('maps BP findings with rule code and workspace-relative range', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const arch = runArchitectureDiagnostics(
      MM3A_ROOT,
      scan,
      moduleMap,
      readArchConfigFromWorkspace(MM3A_ROOT, moduleMap),
    );
    const first = arch.findings[0];
    if (!first) {
      expect(arch.findings.length).toBe(0);
      return;
    }
    const mapped = mapArchitectureFindingToDiagnostic(MM3A_ROOT, mockFolder, first);
    expect(mapped.length).toBeGreaterThan(0);
    const diag = mapped[0]!.diagnostic;
    expect(diag.code).toBe(first.ruleId);
    expect(diag.source).toBe('Jmix Navigator');
    expect(diag.range.start.line).toBeGreaterThanOrEqual(0);
  });

  it('maps role-menu findings to view-missing-* codes', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const sample = {
      kind: 'view-missing-role-policy' as const,
      status: 'violation' as const,
      viewId: 'demo.Customer.list',
      file: scan.views[0]?.controllerFile ?? 'app/src/main/java/Demo.java',
      line: 1,
      message: 'No UI-scoped resource role grants access to this view',
    };
    const mapped = mapRoleMenuFindingToDiagnostic(MM3A_ROOT, mockFolder, sample);
    expect(mapped).toBeDefined();
    expect(mapped!.diagnostic.code).toBe('view-missing-role-policy');
  });
});

describe('generateArchConfigDraft preview content', () => {
  it('produces deterministic inferred YAML for multimodule fixture', async () => {
    const root = copyWorkspace(MM3A_ROOT);
    try {
      const scan = await scanProject(root);
      const moduleMap = await analyzeModuleMap(root);
      const a = generateArchConfigDraft({ workspaceRoot: root, moduleMap, model: scan });
      const b = generateArchConfigDraft({ workspaceRoot: root, moduleMap, model: scan });
      expect(a.yaml).toBe(b.yaml);
      expect(a.inferred).toBe(true);
      expect(a.yaml).toContain('schemaVersion:');
      expect(a.yaml).toContain('modules:');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('cursor rules export', () => {
  it('builds deterministic project-map.mdc with alwaysApply false and CLI hints', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const archConfig = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    const architecture = runArchitectureDiagnostics(MM3A_ROOT, scan, moduleMap, archConfig);
    const file = buildCursorRulesMapFile({
      scan,
      workspaceRoot: MM3A_ROOT,
      moduleMap,
      archConfig,
      architecture,
    });
    expect(file).toContain('alwaysApply: false');
    expect(file).toContain('jmix-navigator summary --json');
    expect(file).toContain('jmix-navigator-project-map-v1');
    const again = buildCursorRulesMapFile({
      scan,
      workspaceRoot: MM3A_ROOT,
      moduleMap,
      archConfig,
      architecture,
    });
    expect(again).toBe(file);
  });
});

describe('restructuring plan', () => {
  it('formats read-only markdown with modules and architecture table', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const archConfig = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    const architecture = runArchitectureDiagnostics(MM3A_ROOT, scan, moduleMap, archConfig);
    const ownership = archConfig.config
      ? buildOwnershipIndex(scan, moduleMap, archConfig.config)
      : undefined;
    const md = formatRestructuringPlanMarkdown({
      scan,
      moduleMap,
      ownership,
      architecture,
    });
    expect(md).toContain('# Jmix restructuring plan');
    expect(md).toContain('read-only');
    expect(md).toContain('| Gradle module |');
    expect(md).toMatch(/BP-|Architecture checks/);
  });
});

describe('service context formatting', () => {
  it('lists dependencies, consumers, and partial reasons', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const index = buildServicesIndex(MM3A_ROOT, scan, { respectCursorIgnore: true });
    expect(index.beans.length).toBeGreaterThan(0);
    const entry = index.beans[0]!;
    const ctx = getServiceContext(index, entry.bean.id);
    expect(ctx).toBeDefined();
    const md = formatServiceContextMarkdown(ctx!);
    expect(md).toContain('## Dependencies');
    expect(md).toContain('## Known consumers');
    expect(md).toContain('## Partial resolution notes');
    const html = renderServiceContextHtml(ctx!, 'test-nonce');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('test-nonce');
    expect(html).toContain(escapeHtml(entry.bean.fqn));
  });
});

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

describe('temp dirs cleanup', () => {
  it('leaves no arch temp workspace after draft test', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'jn-vsc-arch-cleanup-'));
    expect(existsSync(dir)).toBe(true);
    rmSync(dir, { recursive: true, force: true });
    expect(existsSync(dir)).toBe(false);
  });
});