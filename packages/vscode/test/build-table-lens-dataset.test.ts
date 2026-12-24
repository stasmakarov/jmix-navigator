import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject } from '@jmix-navigator/core';
import { validateTableLensData } from '@digitilius/tablelens';
import { describe, expect, it } from 'vitest';

const E2E_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../core/test/fixtures/jmix-composite-e2e',
);
import { buildTableLensDataset } from '../src/phase4/table-lens/build-table-lens-dataset.js';
import { buildTableLensWebviewRows } from '../src/phase4/table-lens/build-table-lens-webview-rows.js';

describe('buildTableLensDataset', () => {
  it('produces data that passes validateTableLensData', async () => {
    const scan = await scanProject(E2E_ROOT);
    const { buildTableLensMetrics } = await import('@jmix-navigator/core');
    const metrics = buildTableLensMetrics(E2E_ROOT, scan);
    const rows = buildTableLensWebviewRows(metrics, scan, false);
    const dataset = buildTableLensDataset(metrics, rows);
    expect(() => validateTableLensData(dataset)).not.toThrow();
    expect(dataset.columns.length).toBeGreaterThan(0);
    expect(dataset.rows.length).toBeGreaterThan(0);
    const entity = dataset.rows.find((r) => r.kind === 'entity');
    expect(entity?.label.length).toBeGreaterThan(0);
    expect(entity?.group).toBeDefined();
    if (entity?.anomalies?.length) {
      expect(entity.anomalies[0].severity).toMatch(/info|warning/);
    }
  });

  it('always includes at least one column when rows are empty', () => {
    const dataset = buildTableLensDataset({}, []);
    expect(dataset.columns).toHaveLength(1);
    expect(dataset.rows).toHaveLength(0);
    expect(() => validateTableLensData(dataset)).not.toThrow();
  });
});