import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { buildTableLensWebviewRows } from '../src/phase4/table-lens/build-table-lens-webview-rows.js';
import { tableLensHeaderCountsFromRows } from '../src/phase4/table-lens/table-lens-header-counts.js';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);

const panelCssPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/phase4/table-lens/webview/panel.css',
);

describe('tableLensHeaderCountsFromRows', () => {
  it('matches visible row counts when wildcard roles are excluded', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { buildTableLensMetrics } = await import('@jmix-navigator/core');
    const metrics = buildTableLensMetrics(E2E_ROOT, scan);
    const rows = buildTableLensWebviewRows(metrics, scan, false);
    const counts = tableLensHeaderCountsFromRows(rows);
    expect(counts.roles).toBe(rows.filter((r) => r.kind === 'role').length);
    expect(counts.entities).toBe(rows.filter((r) => r.kind === 'entity').length);
    expect(counts.views).toBe(rows.filter((r) => r.kind === 'view').length);
    expect(counts.modules).toBe(rows.filter((r) => r.kind === 'module').length);
    const withWildcard = buildTableLensWebviewRows(metrics, scan, true);
    expect(tableLensHeaderCountsFromRows(withWildcard).roles).toBeGreaterThan(counts.roles);
    expect(metrics.summary.totals.roles).toBeGreaterThanOrEqual(counts.roles);
  });
});

describe('TableLens panel.css theme overrides', () => {
  it('targets tl-root data-tl-theme for VS Code variable wins', () => {
    const css = readFileSync(panelCssPath, 'utf8');
    expect(css).toContain('.tl-root[data-tl-theme]');
    expect(css).toMatch(/\.tl-root,\s*\n\.tl-root\[data-tl-theme\]/);
  });
});