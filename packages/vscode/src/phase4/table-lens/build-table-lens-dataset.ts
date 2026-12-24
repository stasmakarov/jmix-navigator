import type { TableLensAnomalyCode } from '@jmix-navigator/core';
import type { TableLensDataset, TableLensMetricColumn } from '@digitilius/tablelens';
import { validateTableLensData } from '@digitilius/tablelens';

import type { TableLensWebviewRow } from './build-table-lens-webview-rows.js';

const METRIC_LABELS: Record<string, string> = {
  attributes: 'Attributes',
  relations: 'Relations',
  views: 'Views',
  roles: 'Roles',
  changesets: 'Changesets',
  findings: 'Findings',
  loc: 'LOC',
  containers: 'Containers',
  actions: 'Actions',
  entityPolicies: 'Entity Policies',
  viewPolicies: 'View Policies',
  menuPolicies: 'Menu Policies',
  entities: 'Entities',
};

const COLUMN_ORDER = [
  'attributes',
  'relations',
  'views',
  'roles',
  'changesets',
  'findings',
  'loc',
  'containers',
  'actions',
  'entityPolicies',
  'viewPolicies',
  'menuPolicies',
  'entities',
] as const;

const WARNING_ANOMALY_CODES = new Set<TableLensAnomalyCode>([
  'overloaded-entity',
  'high-coupling',
  'large-view',
  'no-role-policy',
]);

const INFO_ANOMALY_CODES = new Set<TableLensAnomalyCode>(['no-views', 'unreferenced-view']);

function anomalySeverity(code: string): 'info' | 'warning' | 'critical' | undefined {
  if (WARNING_ANOMALY_CODES.has(code as TableLensAnomalyCode)) {
    return 'warning';
  }
  if (INFO_ANOMALY_CODES.has(code as TableLensAnomalyCode)) {
    return 'info';
  }
  return undefined;
}

function finiteMetrics(metrics: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = value;
    }
  }
  return out;
}

function collectMetricKeys(rows: TableLensWebviewRow[]): string[] {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(finiteMetrics(row.metrics))) {
      keys.add(key);
    }
  }
  const ordered: string[] = [];
  for (const key of COLUMN_ORDER) {
    if (keys.has(key)) {
      ordered.push(key);
      keys.delete(key);
    }
  }
  for (const key of [...keys].sort()) {
    ordered.push(key);
  }
  return ordered;
}

function buildColumns(keys: string[]): TableLensMetricColumn[] {
  if (keys.length === 0) {
    return [{ id: 'loc', label: 'LOC', type: 'metric', sortable: true }];
  }
  return keys.map((id) => ({
    id,
    label: METRIC_LABELS[id] ?? id,
    type: 'metric' as const,
    sortable: true,
  }));
}

export function buildTableLensDataset(
  _metrics: unknown,
  rows: TableLensWebviewRow[],
): TableLensDataset {
  const columnIds = collectMetricKeys(rows);
  const columns = buildColumns(columnIds);
  const columnIdSet = new Set(columns.map((c) => c.id));

  const datasetRows = rows.map((row) => {
    const metrics: Record<string, number> = {};
    for (const [key, value] of Object.entries(finiteMetrics(row.metrics))) {
      if (columnIdSet.has(key)) {
        metrics[key] = value;
      }
    }
    const label = row.name?.trim() || row.id;
    return {
      id: row.id,
      label,
      kind: row.kind,
      group: row.module || '(root)',
      metrics,
      anomalies: (row.anomalies ?? []).map((a) => ({
        code: a.code,
        detail: a.detail,
        observed: a.observed,
        threshold: a.threshold,
        severity: anomalySeverity(a.code),
      })),
      metadata: {
        sourceFile: row.sourceFile,
        sourceLine: row.sourceLine,
        kind: row.kind,
      },
    };
  });

  return validateTableLensData({ columns, rows: datasetRows });
}