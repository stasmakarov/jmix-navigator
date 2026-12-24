import {
  SCHEMA_VERSION,
  buildGroupedEntityGraph,
  type GroupedEntityGraph,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetGroupedEntityGraphInput {
  interModuleOnly?: boolean;
  maxDepth?: number;
  maxNodes?: number;
  maxEdges?: number;
}

export function runGetGroupedEntityGraph(
  snapshotView: SnapshotView,
  input: GetGroupedEntityGraphInput,
  workspaceRoot: string,
) {
  const graph: GroupedEntityGraph = buildGroupedEntityGraph(snapshotView.scan, {
    interModuleOnly: input.interModuleOnly === true,
    maxDepth: input.maxDepth,
    maxNodes: input.maxNodes,
    maxEdges: input.maxEdges,
    workspaceRoot,
    respectCursorIgnore: true,
  });

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: graph.truncated,
    stale: snapshotView.stale,
    data: graph,
  });

  return mcpToolSuccess(
    envelope,
    `get_grouped_entity_graph: ${graph.stats.nodeCount} node(s), ${graph.stats.edgeCount} edge(s), ${graph.stats.moduleCount} module(s)`,
    workspaceRoot,
  );
}