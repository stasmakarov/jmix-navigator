import type { ProjectScanResult } from '../model/index.js';

import { buildProjectGraph } from './build-project-graph.js';
import { resolveGraphNodeTarget, type GraphNodeTargetMatch } from './resolve-graph-node.js';
import type { GraphDirection, GraphEdge, GraphEdgeKind, GraphNode } from './types.js';

export interface QueryNeighborsOptions {
  target: string;
  depth?: number;
  edgeKinds?: GraphEdgeKind[];
  direction?: GraphDirection;
  nodeLimit?: number;
}

export interface QueryNeighborsResult {
  centerId: string;
  depth: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
  error?: 'not_found' | 'ambiguous';
  ambiguousMatches?: GraphNodeTargetMatch[];
}

const DEFAULT_DEPTH = 1;
const DEFAULT_NODE_LIMIT = 100;
const MAX_NODE_LIMIT = 500;

function clampDepth(depth?: number): number {
  const d = depth ?? DEFAULT_DEPTH;
  return Math.min(Math.max(d, 1), 3);
}

function clampNodeLimit(limit?: number): number {
  const l = limit ?? DEFAULT_NODE_LIMIT;
  return Math.min(Math.max(l, 1), MAX_NODE_LIMIT);
}

function edgeAllowed(edge: GraphEdge, kinds?: GraphEdgeKind[]): boolean {
  if (!kinds || kinds.length === 0) {
    return true;
  }
  return kinds.includes(edge.kind);
}

function adjacencyForDirection(
  graph: ReturnType<typeof buildProjectGraph>,
  nodeId: string,
  direction: GraphDirection,
): GraphEdge[] {
  if (direction === 'out') {
    return graph.outgoing.get(nodeId) ?? [];
  }
  if (direction === 'in') {
    return graph.incoming.get(nodeId) ?? [];
  }
  const out = graph.outgoing.get(nodeId) ?? [];
  const inc = graph.incoming.get(nodeId) ?? [];
  const byId = new Map<string, GraphEdge>();
  for (const e of [...out, ...inc]) {
    byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function neighborNodeIds(edge: GraphEdge, current: string): string[] {
  const ids: string[] = [];
  if (edge.from === current) {
    ids.push(edge.to);
  }
  if (edge.to === current) {
    ids.push(edge.from);
  }
  return ids;
}

export function queryNeighbors(
  scan: ProjectScanResult,
  options: QueryNeighborsOptions,
): QueryNeighborsResult {
  const resolved = resolveGraphNodeTarget(scan, options.target);
  if (resolved.status === 'not_found') {
    return {
      centerId: options.target,
      depth: clampDepth(options.depth),
      nodes: [],
      edges: [],
      truncated: false,
      error: 'not_found',
    };
  }
  if (resolved.status === 'ambiguous') {
    return {
      centerId: options.target,
      depth: clampDepth(options.depth),
      nodes: [],
      edges: [],
      truncated: false,
      error: 'ambiguous',
      ambiguousMatches: resolved.matches,
    };
  }

  const depth = clampDepth(options.depth);
  const nodeLimit = clampNodeLimit(options.nodeLimit);
  const direction = options.direction ?? 'both';
  const graph = buildProjectGraph(scan);
  const centerId = resolved.nodeId;

  if (!graph.nodes.has(centerId)) {
    return {
      centerId,
      depth,
      nodes: [],
      edges: [],
      truncated: false,
      error: 'not_found',
    };
  }

  const nodeMap = new Map<string, GraphNode>();
  const edgeMap = new Map<string, GraphEdge>();
  let truncated = false;

  nodeMap.set(centerId, graph.nodes.get(centerId)!);

  let frontier = [centerId];
  const visited = new Set<string>([centerId]);

  for (let hop = 0; hop < depth && frontier.length > 0; hop++) {
    const nextFrontier: string[] = [];
    const sortedFrontier = [...frontier].sort((a, b) => a.localeCompare(b));

    for (const current of sortedFrontier) {
      const edges = adjacencyForDirection(graph, current, direction).filter((e) =>
        edgeAllowed(e, options.edgeKinds),
      );
      for (const edge of edges) {
        for (const nid of neighborNodeIds(edge, current)) {
          if (visited.has(nid)) {
            if (nodeMap.has(nid) && nodeMap.has(current)) {
              edgeMap.set(edge.id, edge);
            }
            continue;
          }
          if (nodeMap.size >= nodeLimit) {
            truncated = true;
            continue;
          }
          const node = graph.nodes.get(nid);
          if (!node) {
            continue;
          }
          visited.add(nid);
          nodeMap.set(nid, node);
          nextFrontier.push(nid);
          edgeMap.set(edge.id, edge);
        }
      }
      if (truncated) {
        break;
      }
    }
    if (truncated) {
      break;
    }
    frontier = [...new Set(nextFrontier)].sort((a, b) => a.localeCompare(b));
  }

  const nodeIds = new Set(nodeMap.keys());
  const nodes = [...nodeMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  const edges = [...edgeMap.values()]
    .filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to))
    .sort((a, b) => a.id.localeCompare(b.id));

  return {
    centerId,
    depth,
    nodes,
    edges,
    truncated,
  };
}