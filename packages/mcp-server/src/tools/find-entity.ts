import {
  filterFindNodeMatchesForExport,
  findNodes,
  SCHEMA_VERSION,
  type EntityFact,
  type FindNodeMatch,
  type ProjectScanResult,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface FindEntityInput {
  query: string;
  module?: string;
  limit?: number;
  exact?: boolean;
}

export interface FindEntityCandidate {
  id: string;
  name: string;
  fqn: string;
  module?: string;
  source: { file: string; line: number };
  provenance: FindNodeMatch['provenance'];
  resolution: FindNodeMatch['resolution'];
}

export interface FindEntityData {
  query: string;
  matchCount: number;
  candidates: FindEntityCandidate[];
  truncated: boolean;
}

function entityById(scan: ProjectScanResult): Map<string, EntityFact> {
  return new Map(scan.entities.map((e) => [e.id, e]));
}

function toCandidate(match: FindNodeMatch, entity: EntityFact | undefined): FindEntityCandidate {
  const fqn = entity?.fqn ?? match.label;
  const name = entity?.entityName ?? match.label;
  return {
    id: match.nodeId,
    name,
    fqn,
    module: match.moduleName,
    source: { file: match.provenance.file, line: match.provenance.line },
    provenance: match.provenance,
    resolution: match.resolution,
  };
}

export function runFindEntity(
  snapshotView: SnapshotView,
  input: FindEntityInput,
  workspaceRoot: string,
) {
  const query = input.query.trim();
  if (!query) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'find_entity requires a non-empty query', workspaceRoot);
  }

  const limit = Math.min(input.limit ?? 20, 100);
  const result = findNodes(snapshotView.scan, {
    query,
    kind: 'entity',
    moduleName: input.module,
    limit,
    exact: input.exact ?? false,
  });

  const byId = entityById(snapshotView.scan);
  const exportedMatches = filterFindNodeMatchesForExport(result.matches, workspaceRoot);
  const candidates = exportedMatches.map((m) => toCandidate(m, byId.get(m.nodeId)));
  const data: FindEntityData = {
    query: result.query,
    matchCount: candidates.length,
    candidates,
    truncated: result.truncated || candidates.length < result.matches.length,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: result.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `find_entity: ${data.matchCount} match(es) for "${query}"`,
    ...data.candidates.map(
      (c) =>
        `- ${c.id} ${c.fqn}${c.module ? ` [${c.module}]` : ''} (${c.source.file}:${c.source.line})${c.resolution === 'ambiguous' ? ' [ambiguous]' : ''}`,
    ),
  ];
  if (result.truncated) {
    lines.push('(truncated to limit)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}