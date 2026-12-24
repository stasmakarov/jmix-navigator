import { SCHEMA_VERSION, buildFocusGraph, type FocusGraph } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetFocusGraphInput {
  centerId: string;
  hops?: 1 | 2;
  maxNodes?: number;
}

export type GetFocusGraphData =
  | { centerId: string; graph: FocusGraph }
  | { centerId: string; candidates?: { nodeId: string }[] };

export function runGetFocusGraph(
  snapshotView: SnapshotView,
  input: GetFocusGraphInput,
  workspaceRoot: string,
) {
  const centerId = input.centerId.trim();
  if (!centerId) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { centerId },
    });
    return mcpToolError(envelope, 'get_focus_graph requires centerId', workspaceRoot);
  }

  const depth = input.hops ?? 1;
  const result = buildFocusGraph(snapshotView.scan, centerId, {
    depth,
    maxNodes: input.maxNodes,
    excludeWildcardRoles: true,
    workspaceRoot,
    respectCursorIgnore: true,
  });

  if (result.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { centerId },
    });
    return mcpToolError(envelope, `Unknown focus center: "${centerId}"`, workspaceRoot);
  }

  if (result.status === 'ambiguous') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        centerId,
        candidates: result.matches.map((nodeId) => ({ nodeId })),
      },
    });
    return mcpToolError(
      envelope,
      `Center "${centerId}" is ambiguous (${result.matches.length} nodes)`,
      workspaceRoot,
    );
  }

  const { graph } = result;
  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: graph.truncated,
    stale: snapshotView.stale,
    data: { centerId: graph.centerId, graph },
  });

  return mcpToolSuccess(
    envelope,
    `get_focus_graph: ${graph.stats.nodeCount} node(s), ${graph.stats.edgeCount} edge(s), depth ${graph.stats.depth}`,
    workspaceRoot,
  );
}