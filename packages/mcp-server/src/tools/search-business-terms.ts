import { SCHEMA_VERSION, searchBusinessTerms } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface SearchBusinessTermsInput {
  query: string;
  limit?: number;
}

export function runSearchBusinessTerms(
  snapshotView: SnapshotView,
  input: SearchBusinessTermsInput,
  workspaceRoot: string,
) {
  const query = input.query.trim();
  if (!query) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { query },
    });
    return mcpToolError(envelope, 'search_business_terms requires a non-empty query', workspaceRoot);
  }

  const result = searchBusinessTerms(snapshotView.scan, query, { limit: input.limit });
  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: result.truncated,
    stale: snapshotView.stale,
    data: result,
  });

  return mcpToolSuccess(
    envelope,
    `search_business_terms: ${result.hits.length} hit(s) of ${result.totalHits} for "${query}"`,
    workspaceRoot,
  );
}