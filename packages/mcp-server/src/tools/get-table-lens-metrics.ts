import { SCHEMA_VERSION, buildTableLensMetrics } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { shapeTableLensMetrics, type TableLensKind } from './projection-helpers.js';

export interface GetTableLensMetricsInput {
  kind?: TableLensKind;
  sortBy?: string;
  limit?: number;
}

export function runGetTableLensMetrics(
  snapshotView: SnapshotView,
  input: GetTableLensMetricsInput,
  workspaceRoot: string,
) {
  const allowedSortKeys = new Set([
    'name',
    'module',
    'attributeCount',
    'relationCount',
    'viewCount',
    'roleCount',
    'changesetCount',
    'findingCount',
    'loc',
    'viewId',
    'dataContainerCount',
    'actionCount',
  ]);
  if (input.sortBy && !allowedSortKeys.has(input.sortBy)) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { sortBy: input.sortBy },
    });
    return mcpToolError(
      envelope,
      `Unknown sortBy "${input.sortBy}"; allowed: ${[...allowedSortKeys].sort().join(', ')}`,
      workspaceRoot,
    );
  }

  if (input.kind && input.kind !== 'entity' && input.kind !== 'view') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { kind: input.kind },
    });
    return mcpToolError(envelope, 'kind must be "entity" or "view"', workspaceRoot);
  }

  const raw = buildTableLensMetrics(workspaceRoot, snapshotView.scan, {
    respectCursorIgnore: true,
  });
  const { metrics, truncated: rowTruncated } = shapeTableLensMetrics(raw, {
    kind: input.kind,
    sortBy: input.sortBy,
    limit: input.limit,
  });

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: rowTruncated,
    stale: snapshotView.stale,
    data: metrics,
  });

  return mcpToolSuccess(
    envelope,
    `get_table_lens_metrics: ${metrics.entities.length} entity row(s), ${metrics.views.length} view row(s)`,
    workspaceRoot,
  );
}