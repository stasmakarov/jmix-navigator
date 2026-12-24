import type { SchemaChronologyResult, SchemaChronologyTable } from '@jmix-navigator/core';

function formatTableSection(table: SchemaChronologyTable, limit: number): string[] {
  const lines: string[] = [];
  lines.push(`### ${table.displayTableName || table.tableName}`);
  if (table.entityFqn) {
    lines.push(`Entity: \`${table.entityFqn}\``);
  }
  const changesets = table.changesets.slice(0, limit);
  lines.push(`Changesets: ${table.changesets.length}${table.changesets.length > changesets.length ? ` (showing ${changesets.length})` : ''}`);
  for (const cs of changesets) {
    const partial = cs.partial ? ' [partial]' : '';
    lines.push(`- \`${cs.changesetId}\` @ ${cs.changelogFile}${partial}`);
  }
  if (table.entityColumnsWithoutChangelog.length > 0) {
    lines.push(
      `Columns without changelog: ${table.entityColumnsWithoutChangelog.map((c) => c.name).join(', ')}`,
    );
  }
  lines.push('');
  return lines;
}

export function formatTimelineText(
  result: SchemaChronologyResult,
  tableFilter: string | undefined,
  limit: number,
): string {
  const lines: string[] = [];
  lines.push('# Schema chronology');
  lines.push('');
  if (result.partial) {
    lines.push(`**Partial:** ${result.partialReasons.join(', ')}`);
    lines.push('');
  }

  let tables = result.tables;
  if (tableFilter) {
    const needle = tableFilter.toLowerCase();
    tables = tables.filter(
      (t) =>
        t.tableName.toLowerCase().includes(needle) ||
        t.displayTableName.toLowerCase().includes(needle),
    );
  }

  if (tables.length === 0) {
    lines.push(tableFilter ? `_No tables matching "${tableFilter}"._` : '_No tables._');
    lines.push('');
    return lines.join('\n');
  }

  for (const table of tables) {
    lines.push(...formatTableSection(table, limit));
  }

  return lines.join('\n');
}