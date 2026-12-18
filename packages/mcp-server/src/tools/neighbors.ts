import {
  filterGraphNodesAndEdges,
  GRAPH_EDGE_KINDS,
  SCHEMA_VERSION,
  queryNeighbors,
  type GraphEdgeKind,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface NeighborsInput {
  target: string;
  depth?: number;
  edgeKinds?: GraphEdgeKind[];
  direction?: 'in' | 'out' | 'both';
  nodeLimit?: number;
}

export function runNeighbors(
  snapshotView: SnapshotView,
  input: NeighborsInput,
  workspaceRoot: string,
) {
  const target = input.target.trim();
  if (!target) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'neighbors requires a non-empty target', workspaceRoot);
  }

  if (input.edgeKinds?.some((k) => !GRAPH_EDGE_KINDS.includes(k))) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target },
    });
    return mcpToolError(
      envelope,
      `Unknown edge kind; allowed: ${GRAPH_EDGE_KINDS.join(', ')}`,
      workspaceRoot,
    );
  }

  const result = queryNeighbors(snapshotView.scan, {
    target,
    depth: input.depth,
    edgeKinds: input.edgeKinds,
    direction: input.direction,
    nodeLimit: input.nodeLimit,
  });

  if (result.error === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target, nodes: [], edges: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${target}"`, workspaceRoot);
  }

  if (result.error === 'ambiguous') {
    const lines = [
      `Target "${target}" is ambiguous (${result.ambiguousMatches?.length ?? 0} nodes):`,
      ...(result.ambiguousMatches?.map((m) => `  - ${m.nodeId} (${m.kind}) ${m.label}`) ?? []),
    ];
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        target,
        candidates: result.ambiguousMatches,
      },
    });
    return mcpToolError(envelope, lines.join('\n'), workspaceRoot);
  }

  const filtered = filterGraphNodesAndEdges(
    result.nodes,
    result.edges,
    workspaceRoot,
  );
  if (!filtered.nodes.some((n) => n.id === result.centerId)) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target, nodes: [], edges: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${target}"`, workspaceRoot);
  }

  const data = {
    target,
    centerId: result.centerId,
    depth: result.depth,
    nodes: filtered.nodes,
    edges: filtered.edges,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: result.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `neighbors: ${filtered.nodes.length} node(s), ${filtered.edges.length} edge(s) within depth ${result.depth}`,
    `center: ${result.centerId}`,
  ];
  if (result.truncated) {
    lines.push('(node limit reached)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}