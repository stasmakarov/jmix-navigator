import { SCHEMA_VERSION, listMissingTranslations } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface ListMissingTranslationsInput {
  module?: string;
  bundle?: string;
  locales?: string[];
  includeEmpty?: boolean;
  limit?: number;
  cursor?: string;
}

export interface ListMissingTranslationsData {
  items: unknown[];
  total: number;
  nextCursor: string | null;
}

export function runListMissingTranslations(
  snapshotView: SnapshotView,
  input: ListMissingTranslationsInput,
  workspaceRoot: string,
) {
  const listed = listMissingTranslations(snapshotView.scan, {
    workspaceRoot,
    module: input.module,
    bundle: input.bundle,
    locales: input.locales,
    includeEmpty: input.includeEmpty,
  });

  const paged = paginateArray(listed.items, snapshotView.modelRevision, {
    tool: 'list_missing_translations',
    filters: {
      module: input.module ?? null,
      bundle: input.bundle ?? null,
      locales: input.locales ?? null,
      includeEmpty: input.includeEmpty !== false,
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
      } satisfies ListMissingTranslationsData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: ListMissingTranslationsData = {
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
    `list_missing_translations: ${paged.page.items.length} of ${paged.page.total} row(s)`,
  ];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}