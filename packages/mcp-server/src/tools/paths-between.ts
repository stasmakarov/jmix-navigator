import {
  buildProjectGraph,
  filterGraphPathsForExport,
  GRAPH_EDGE_KINDS,
  isGraphNodeExportable,
  SCHEMA_VERSION,
  queryPathsBetween,
  type GraphEdgeKind,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface PathsBetweenInput {
  from: string;
  to: string;
  maxDepth?: number;
  edgeKinds?: GraphEdgeKind[];
  limit?: number;
}

export function runPathsBetween(
  snapshotView: SnapshotView,
  input: PathsBetweenInput,
  workspaceRoot: string,
) {
  const from = input.from.trim();
  const to = input.to.trim();
  if (!from || !to) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'paths_between requires non-empty from and to', workspaceRoot);
  }

  if (input.edgeKinds?.some((k) => !GRAPH_EDGE_KINDS.includes(k))) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from, to },
    });
    return mcpToolError(
      envelope,
      `Unknown edge kind; allowed: ${GRAPH_EDGE_KINDS.join(', ')}`,
      workspaceRoot,
    );
  }

  const result = queryPathsBetween(snapshotView.scan, {
    from,
    to,
    maxDepth: input.maxDepth,
    edgeKinds: input.edgeKinds,
    pathLimit: input.limit,
  });

  if (result.error === 'unknown_from') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from, to, paths: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${from}"`, workspaceRoot);
  }
  if (result.error === 'unknown_to') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from: result.fromId, to, paths: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${to}"`, workspaceRoot);
  }
  if (result.error === 'ambiguous_from') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from, candidates: result.ambiguousFrom },
    });
    return mcpToolError(envelope, `Ambiguous from node: "${from}"`, workspaceRoot);
  }
  if (result.error === 'ambiguous_to') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { to, candidates: result.ambiguousTo },
    });
    return mcpToolError(envelope, `Ambiguous to node: "${to}"`, workspaceRoot);
  }

  const graph = buildProjectGraph(snapshotView.scan);
  if (!isGraphNodeExportable(result.fromId, graph.nodes, workspaceRoot)) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from, to, paths: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${from}"`, workspaceRoot);
  }
  if (!isGraphNodeExportable(result.toId, graph.nodes, workspaceRoot)) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { from: result.fromId, to, paths: [] },
    });
    return mcpToolError(envelope, `Unknown graph node: "${to}"`, workspaceRoot);
  }

  const pathNodeIds = new Set<string>();
  for (const p of result.paths) {
    for (const e of p.edges) {
      pathNodeIds.add(e.from);
      pathNodeIds.add(e.to);
    }
  }
  const pathNodes = [...pathNodeIds]
    .map((id) => graph.nodes.get(id))
    .filter((n): n is NonNullable<typeof n> => n !== undefined);

  const paths = filterGraphPathsForExport(result.paths, pathNodes, workspaceRoot, {
    fromId: result.fromId,
    toId: result.toId,
  });

  const data = {
    fromId: result.fromId,
    toId: result.toId,
    maxDepth: result.maxDepth,
    paths,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: result.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `paths_between: ${paths.length} shortest path(s) from ${result.fromId} to ${result.toId}`,
  ];
  if (paths.length === 0) {
    lines.push('(no path within maxDepth)');
  }
  if (result.truncated) {
    lines.push('(path limit reached)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}