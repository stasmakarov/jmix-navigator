import {
  SCHEMA_VERSION,
  buildSchemaChronology,
  type SchemaChronologyChangesetEntry,
  type SchemaChronologyResult,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

/** Default cap on tables and ordered changesets when the caller omits `limit`. */
export const DEFAULT_SCHEMA_CHRONOLOGY_LIMIT = 100;

export interface GetSchemaChronologyInput {
  table?: string;
  limit?: number;
}

function changesetTouchingId(cs: SchemaChronologyChangesetEntry): string {
  return cs.factId;
}

function shapeSchemaChronology(
  chronology: SchemaChronologyResult,
  tableFilter: string | undefined,
  limit: number,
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

  if (tables.length > limit) {
    tables = tables.slice(0, limit);
    truncated = true;
  }

  const touchingIds = new Set<string>();
  const cappedTables = tables.map((t) => {
    for (const cs of t.changesets) {
      touchingIds.add(changesetTouchingId(cs));
    }
    if (t.changesets.length <= limit) {
      return t;
    }
    truncated = true;
    return { ...t, changesets: t.changesets.slice(0, limit) };
  });
  tables = cappedTables;

  let orderedChangesets = chronology.orderedChangesets;
  if (tableFilter?.trim()) {
    orderedChangesets = orderedChangesets.filter((cs) =>
      touchingIds.has(changesetTouchingId(cs)),
    );
  }
  if (orderedChangesets.length > limit) {
    truncated = true;
    orderedChangesets = orderedChangesets.slice(0, limit);
  }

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
  const limit =
    input.limit !== undefined && input.limit >= 1
      ? Math.min(input.limit, 500)
      : DEFAULT_SCHEMA_CHRONOLOGY_LIMIT;

  const chronology = await buildSchemaChronology(workspaceRoot, snapshotView.scan, {
    respectCursorIgnore: true,
  });
  const { result, truncated } = shapeSchemaChronology(chronology, input.table, limit);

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