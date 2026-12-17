import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { runDiagnostics, scanProject } from '../src/index.js';
import { readTextFileOrNull } from '../src/discovery/read-text.js';
import { loadDescriptorParseCache } from '../src/scanner/view/link-views.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'jmix-composite-e2e',
);

describe('MVP diagnostics', () => {
  it('flags missing msg:// menu key and missing Liquibase columns with stable ids', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { parseByPath } = await loadDescriptorParseCache(E2E_ROOT, scan.modules, (abs) =>
      readTextFileOrNull(abs),
    );
    const diagnostics = runDiagnostics({ scan, viewParseByPath: parseByPath });

    const missingKey = diagnostics.filter((d) => d.ruleId === 'missing-message-key');
    expect(missingKey.some((d) => d.status === 'violation')).toBe(true);
    const menuMissing = missingKey.find(
      (d) => d.subject.includes('com.e2e.admin/menu.application') && d.status === 'violation',
    );
    expect(menuMissing).toBeDefined();
    expect(menuMissing!.id).toMatch(/^diagnostic:missing-message-key:/);

    const columnDiags = diagnostics.filter((d) => d.ruleId === 'column-not-in-liquibase');
    const asset = scan.entities.find((e) => e.entityName === 'e2e_Asset');
    expect(asset).toBeDefined();
    const colViolation = columnDiags.find(
      (d) =>
        d.status === 'violation' &&
        d.entityId === asset!.id &&
        d.subject.includes('NAME'),
    );
    expect(colViolation).toBeDefined();

    const ticket = scan.entities.find((e) => e.entityName === 'e2e_Ticket');
    expect(
      columnDiags.some(
        (d) => d.status === 'violation' && d.entityId === ticket!.id && d.subject.includes('ASSET_ID'),
      ),
    ).toBe(true);

    const idSet = new Set(diagnostics.map((d) => d.id));
    expect(idSet.size).toBe(diagnostics.length);
  });

  it('emits unknown (not violation) when project has no message bundles', async () => {
    const scan = await scanProject(E2E_ROOT);
    const savedEntries = scan.messageEntries;
    const savedBundles = scan.messageBundles;
    const savedDiscovered = scan.modules.map((m) => ({
      id: m.id,
      bundles: [...m.discoveredFiles.messageBundles],
    }));

    scan.messageEntries = [];
    scan.messageBundles = [];
    for (const mod of scan.modules) {
      mod.discoveredFiles.messageBundles = [];
    }

    const { parseByPath } = await loadDescriptorParseCache(E2E_ROOT, scan.modules, () =>
      Promise.resolve(null),
    );
    const diagnostics = runDiagnostics({ scan, viewParseByPath: parseByPath });

    scan.messageEntries = savedEntries;
    scan.messageBundles = savedBundles;
    for (const saved of savedDiscovered) {
      const mod = scan.modules.find((m) => m.id === saved.id);
      if (mod) {
        mod.discoveredFiles.messageBundles = saved.bundles;
      }
    }

    expect(
      diagnostics.some(
        (d) =>
          d.ruleId === 'missing-message-key' &&
          d.status === 'unknown' &&
          d.subject === 'project',
      ),
    ).toBe(true);
    expect(diagnostics.some((d) => d.ruleId === 'missing-message-key' && d.status === 'violation')).toBe(
      false,
    );
  });
});