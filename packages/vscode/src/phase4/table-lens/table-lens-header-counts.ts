import type { TableLensWebviewRow } from './build-table-lens-webview-rows.js';

export type TableLensRowKind = TableLensWebviewRow['kind'];

export interface TableLensHeaderCounts {
  entities: number;
  views: number;
  roles: number;
  modules: number;
  anomalies: number;
}

export interface TableLensHeaderRowLike {
  kind?: string;
  anomalies?: readonly unknown[];
}

export function tableLensHeaderCountsFromHeaderRows(rows: TableLensHeaderRowLike[]): TableLensHeaderCounts {
  const count = (kind: TableLensRowKind) =>
    rows.filter((r) => r.kind === kind).length;
  const anomalies = rows.reduce((n, r) => n + (r.anomalies?.length ?? 0), 0);
  return {
    entities: count('entity'),
    views: count('view'),
    roles: count('role'),
    modules: count('module'),
    anomalies,
  };
}

export function tableLensHeaderCountsFromRows(rows: TableLensWebviewRow[]): TableLensHeaderCounts {
  return tableLensHeaderCountsFromHeaderRows(rows);
}