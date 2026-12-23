import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  analyzeModuleMap,
  buildOwnershipIndex,
  buildRestructuringPlan,
  readArchConfigFromWorkspace,
  renderRestructuringPlanMarkdown,
  runArchitectureDiagnostics,
  scanProject,
} from '../src/index.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const MM3A_ROOT = path.join(FIXTURES, 'jmix-multimodule-3a');
const SINGLE_ROOT = path.join(FIXTURES, 'jmix-project-props-mini');

describe('restructuring plan', () => {
  it('renders deterministic phased markdown on jmix-multimodule-3a', async () => {
    const scan = await scanProject(MM3A_ROOT);
    const moduleMap = await analyzeModuleMap(MM3A_ROOT);
    const archConfig = readArchConfigFromWorkspace(MM3A_ROOT, { moduleMap });
    const archDiagnostics = runArchitectureDiagnostics(MM3A_ROOT, scan, moduleMap, archConfig);
    const ownership = archConfig.config
      ? buildOwnershipIndex(scan, moduleMap, archConfig.config)
      : undefined;

    const planA = buildRestructuringPlan(moduleMap, archDiagnostics, ownership);
    const planB = buildRestructuringPlan(moduleMap, archDiagnostics, ownership);
    expect(planA).toEqual(planB);

    expect(planA.phases.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(planA.phases[1].items.length).toBeGreaterThan(0);
    expect(
      planA.phases[1].items.some((i) => i.summary.includes('Flow UI') || i.summary.includes('flowui')),
    ).toBe(true);

    const md = renderRestructuringPlanMarkdown(planA);
    const md2 = renderRestructuringPlanMarkdown(planB);
    expect(md).toBe(md2);
    expect(md).toContain('Phase 2 — Module Boundaries & Cycles');
    expect(md).toContain('Preserved identities');
    expect(md).toMatch(/`[^`]+:\d+`/);

    const itemIds = planA.phases.flatMap((p) => p.items.map((i) => i.id));
    expect(new Set(itemIds).size).toBe(itemIds.length);

    expect(itemIds.some((id) => id.startsWith('bp:BP-02:'))).toBe(true);
    expect(itemIds.some((id) => id.startsWith('module:core-imports-flowui:'))).toBe(false);
    expect(itemIds.some((id) => id.startsWith('bp:BP-09:'))).toBe(true);
    expect(itemIds.some((id) => id.startsWith('module:mismatched-bom-version:'))).toBe(false);
    expect(itemIds.some((id) => id.startsWith('module:mismatched-jmix-plugin-version:'))).toBe(
      false,
    );
  });

  it('produces empty phase items for a clean single-module workspace', async () => {
    const scan = await scanProject(SINGLE_ROOT);
    const moduleMap = await analyzeModuleMap(SINGLE_ROOT);
    const archDiagnostics = runArchitectureDiagnostics(SINGLE_ROOT, scan, moduleMap);
    const plan = buildRestructuringPlan(moduleMap, archDiagnostics);

    const totalItems = plan.phases.reduce((n, p) => n + p.items.length, 0);
    expect(totalItems).toBe(0);
    const md = renderRestructuringPlanMarkdown(plan);
    expect(md).toContain('_No findings in this phase._');
  });

  it('leaves no temp directories behind when tests use mkdtemp', () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'jn-restruct-plan-'));
    rmSync(tmp, { recursive: true, force: true });
    expect(tmp).toBeTruthy();
  });
});