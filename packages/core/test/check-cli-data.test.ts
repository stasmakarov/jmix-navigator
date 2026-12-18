import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  buildCheckData,
  checkHasViolations,
  parseDiagnosticRuleFilter,
  runDiagnostics,
  scanProject,
} from '../src/index.js';
import { readTextFileOrNull } from '../src/discovery/read-text.js';
import { loadDescriptorParseCache } from '../src/scanner/view/link-views.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

describe('check data', () => {
  it('flags violations on the composite e2e fixture', async () => {
    const scan = await scanProject(E2E_ROOT);
    const data = buildCheckData(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter([]),
    });
    expect(data.diagnostics.violations.length).toBeGreaterThan(0);
    expect(checkHasViolations(data)).toBe(true);
    expect(data.scanIssues.gaps).toEqual(expect.any(Array));
    expect(data.scanIssues.unresolved).toEqual(expect.any(Array));
    expect(data.scanIssues.conflicts).toEqual(expect.any(Array));
  });

  it('returns unknown-only findings with exit-equivalent no violations', async () => {
    const scan = await scanProject(E2E_ROOT);
    const savedEntries = scan.messageEntries;
    const savedBundles = scan.messageBundles;
    const savedDiscovered = scan.modules.map((m) => ({
      id: m.id,
      bundles: [...m.discoveredFiles.messageBundles],
    }));

    scan.messageEntries = [];
    scan.messageBundles = [];
    scan.diagnostics = [];
    for (const mod of scan.modules) {
      mod.discoveredFiles.messageBundles = [];
    }

    const { parseByPath } = await loadDescriptorParseCache(E2E_ROOT, scan.modules, () =>
      Promise.resolve(null),
    );
    scan.diagnostics = runDiagnostics({ scan, viewParseByPath: parseByPath });

    const data = buildCheckData(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter(['missing-message-key']),
    });

    scan.messageEntries = savedEntries;
    scan.messageBundles = savedBundles;
    for (const saved of savedDiscovered) {
      const mod = scan.modules.find((m) => m.id === saved.id);
      if (mod) {
        mod.discoveredFiles.messageBundles = saved.bundles;
      }
    }

    expect(data.diagnostics.violations).toHaveLength(0);
    expect(data.diagnostics.unknown.length).toBeGreaterThan(0);
    expect(checkHasViolations(data)).toBe(false);
  });

  it('filters diagnostics by requested rules only', async () => {
    const scan = await scanProject(E2E_ROOT);
    const all = buildCheckData(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter([]),
    });
    const onlyKeys = buildCheckData(scan, {
      workspaceRoot: E2E_ROOT,
      ruleFilter: parseDiagnosticRuleFilter(['missing-message-key']),
    });

    const keyCount = all.diagnostics.violations.filter(
      (d) => d.ruleId === 'missing-message-key',
    ).length;
    expect(onlyKeys.diagnostics.violations).toHaveLength(keyCount);
    expect(
      onlyKeys.diagnostics.violations.every((d) => d.ruleId === 'missing-message-key'),
    ).toBe(true);
    expect(onlyKeys.rulesRequested).toEqual(['missing-message-key']);
  });
});