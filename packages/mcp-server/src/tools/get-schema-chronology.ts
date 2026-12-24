import {
  SCHEMA_VERSION,
  buildSchemaChronology,
  type SchemaChronologyResult,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetSchemaChronologyInput {
  table?: string;
  limit?: number;
}

function shapeSchemaChronology(
  chronology: SchemaChronologyResult,
  tableFilter: string | undefined,
  limit: number | undefined,
): { result: SchemaChronologyResult; truncated: boolean } {
  let tables = chronology.tables;
  let truncated = false;

  if (tableFilter?.trim()) {
    const needle = tableFilter.trim().toLowerCase();
    tables = tables.filter(
      (t) =>
        t.tableName.toLowerCase().includes(needle) ||
        t.displayTableName.toLowerCase().includes(needle),
    );
  }

  if (limit !== undefined && limit >= 1) {
    const cappedTables = tables.map((t) => {
      if (t.changesets.length <= limit) {
        return t;
      }
      truncated = true;
      return { ...t, changesets: t.changesets.slice(0, limit) };
    });
    tables = cappedTables;
    if (chronology.orderedChangesets.length > limit) {
      truncated = true;
    }
  }

  const orderedChangesets =
    limit !== undefined && limit >= 1
      ? chronology.orderedChangesets.slice(0, limit)
      : chronology.orderedChangesets;

  return {
    result: { ...chronology, tables, orderedChangesets },
    truncated,
  };
}

export async function runGetSchemaChronology(
  snapshotView: SnapshotView,
  input: GetSchemaChronologyInput,
  workspaceRoot: string,
) {
  const chronology = await buildSchemaChronology(workspaceRoot, snapshotView.scan, {
    respectCursorIgnore: true,
  });
  const { result, truncated } = shapeSchemaChronology(
    chronology,
    input.table,
    input.limit,
  );

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated,
    stale: snapshotView.stale,
    data: result,
  });

  return mcpToolSuccess(
    envelope,
    `get_schema_chronology: ${result.tables.length} table(s), ${result.orderedChangesets.length} ordered changeset(s)`,
    workspaceRoot,
  );
}