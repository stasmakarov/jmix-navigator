import { SCHEMA_VERSION, listUnresolvedReferences } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface ListUnresolvedInput {
  module?: string;
  kind?: string;
  limit?: number;
  cursor?: string;
}

export interface ListUnresolvedData {
  items: unknown[];
  total: number;
  nextCursor: string | null;
}

export function runListUnresolved(
  snapshotView: SnapshotView,
  input: ListUnresolvedInput,
  workspaceRoot: string,
) {
  const listed = listUnresolvedReferences(snapshotView.scan, {
    workspaceRoot,
    module: input.module,
    kind: input.kind,
  });

  const paged = paginateArray(listed.items, snapshotView.modelRevision, {
    tool: 'list_unresolved',
    filters: {
      module: input.module ?? null,
      kind: input.kind ?? null,
    },
  }, {
    limit: input.limit,
    cursor: input.cursor,
  });

  if (paged.cursorError) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        items: [],
        total: listed.items.length,
        nextCursor: null,
      } satisfies ListUnresolvedData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: ListUnresolvedData = {
    items: paged.page.items,
    total: paged.page.total,
    nextCursor: paged.page.nextCursor,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: paged.page.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `list_unresolved: ${paged.page.items.length} of ${paged.page.total} reference(s)`,
  ];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}