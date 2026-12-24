import type {
  TableLensEntityRow,
  TableLensMetrics,
  TableLensViewRow,
} from '@jmix-navigator/core';

import type { TableLensKind } from './parse-tablelens-args.js';

function cmpNum(a: number, b: number): number {
  return a - b;
}

function cmpStr(a: string, b: string): number {
  return a.localeCompare(b);
}

export function sortEntityRows(rows: TableLensEntityRow[], field: string): TableLensEntityRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    switch (field) {
      case 'module':
        return cmpStr(a.module, b.module) || cmpStr(a.name, b.name);
      case 'attributeCount':
        return cmpNum(b.attributeCount, a.attributeCount) || cmpStr(a.name, b.name);
      case 'relationCount':
        return cmpNum(b.relationCount, a.relationCount) || cmpStr(a.name, b.name);
      case 'viewCount':
        return cmpNum(b.viewCount, a.viewCount) || cmpStr(a.name, b.name);
      case 'roleCount':
        return cmpNum(b.roleCount, a.roleCount) || cmpStr(a.name, b.name);
      case 'changesetCount':
        return cmpNum(b.changesetCount, a.changesetCount) || cmpStr(a.name, b.name);
      case 'findingCount':
        return cmpNum(b.findingCount, a.findingCount) || cmpStr(a.name, b.name);
      case 'loc':
        return cmpNum(b.loc, a.loc) || cmpStr(a.name, b.name);
      default:
        return cmpStr(a.name, b.name);
    }
  });
  return sorted;
}

export function sortViewRows(rows: TableLensViewRow[], field: string): TableLensViewRow[] {
  const sorted = [...rows];
  sorted.sort((a, b) => {
    switch (field) {
      case 'module':
        return cmpStr(a.module, b.module) || cmpStr(a.viewId, b.viewId);
      case 'dataContainerCount':
        return cmpNum(b.dataContainerCount, a.dataContainerCount) || cmpStr(a.viewId, b.viewId);
      case 'actionCount':
        return cmpNum(b.actionCount, a.actionCount) || cmpStr(a.viewId, b.viewId);
      case 'roleCount':
        return cmpNum(b.roleCount, a.roleCount) || cmpStr(a.viewId, b.viewId);
      case 'findingCount':
        return cmpNum(b.findingCount, a.findingCount) || cmpStr(a.viewId, b.viewId);
      case 'loc':
        return cmpNum(b.loc, a.loc) || cmpStr(a.viewId, b.viewId);
      default:
        return cmpStr(a.viewId, b.viewId);
    }
  });
  return sorted;
}

export function formatTablelensText(
  metrics: TableLensMetrics,
  kind: TableLensKind,
  sortField: string,
  limit: number,
): string {
  const lines: string[] = [];
  lines.push('# TableLens metrics');
  lines.push('');
  const { summary } = metrics;
  lines.push(
    `**Totals:** ${summary.totals.entities} entities, ${summary.totals.views} views, ${summary.totals.modules} modules, ${summary.totals.roles} roles`,
  );
  lines.push('');

  if (kind === 'role' || kind === 'module') {
    if (kind === 'module') {
      lines.push(`Modules: **${summary.totals.modules}**`);
    } else {
      lines.push(`Roles: **${summary.totals.roles}**`);
    }
    lines.push('');
    return lines.join('\n');
  }

  if (kind === 'entity' || kind === 'all') {
    const rows = sortEntityRows(metrics.entities, sortField).slice(0, limit);
    lines.push(`## Entities (top ${rows.length})`);
    lines.push('');
    lines.push('| Name | Module | Attr | Rel | Views | Roles | Findings | LOC |');
    lines.push('|------|--------|------|-----|-------|-------|----------|-----|');
    for (const row of rows) {
      lines.push(
        `| ${row.name} | ${row.module} | ${row.attributeCount} | ${row.relationCount} | ${row.viewCount} | ${row.roleCount} | ${row.findingCount} | ${row.loc} |`,
      );
    }
    lines.push('');
  }

  if (kind === 'view' || kind === 'all') {
    const field = kind === 'all' && sortField === 'name' ? 'viewId' : sortField;
    const rows = sortViewRows(metrics.views, field).slice(0, limit);
    lines.push(`## Views (top ${rows.length})`);
    lines.push('');
    lines.push('| View | Module | DC | Actions | Roles | Findings | LOC |');
    lines.push('|------|--------|----|---------|-------|----------|-----|');
    for (const row of rows) {
      lines.push(
        `| ${row.viewId} | ${row.module} | ${row.dataContainerCount} | ${row.actionCount} | ${row.roleCount} | ${row.findingCount} | ${row.loc} |`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}