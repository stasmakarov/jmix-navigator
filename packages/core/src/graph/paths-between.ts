import type { ProjectScanResult } from '../model/index.js';

import { buildProjectGraph } from './build-project-graph.js';
import { resolveGraphNodeTarget, type GraphNodeTargetMatch } from './resolve-graph-node.js';
import type { GraphEdge, GraphEdgeKind } from './types.js';

export interface QueryPathsBetweenOptions {
  from: string;
  to: string;
  maxDepth?: number;
  edgeKinds?: GraphEdgeKind[];
  pathLimit?: number;
}

export interface GraphPath {
  edges: GraphEdge[];
}

export interface QueryPathsBetweenResult {
  fromId: string;
  toId: string;
  maxDepth: number;
  paths: GraphPath[];
  truncated: boolean;
  error?: 'unknown_from' | 'unknown_to' | 'ambiguous_from' | 'ambiguous_to';
  ambiguousFrom?: GraphNodeTargetMatch[];
  ambiguousTo?: GraphNodeTargetMatch[];
}

const DEFAULT_PATH_LIMIT = 20;
const MAX_PATH_LIMIT = 100;

function clampDepth(depth?: number): number {
  const d = depth ?? 1;
  return Math.min(Math.max(d, 1), 3);
}

function clampPathLimit(limit?: number): number {
  const l = limit ?? DEFAULT_PATH_LIMIT;
  return Math.min(Math.max(l, 1), MAX_PATH_LIMIT);
}

function edgeAllowed(edge: GraphEdge, kinds?: GraphEdgeKind[]): boolean {
  if (!kinds || kinds.length === 0) {
    return true;
  }
  return kinds.includes(edge.kind);
}

function adjacencyBoth(
  graph: ReturnType<typeof buildProjectGraph>,
  nodeId: string,
): GraphEdge[] {
  const out = graph.outgoing.get(nodeId) ?? [];
  const inc = graph.incoming.get(nodeId) ?? [];
  const byId = new Map<string, GraphEdge>();
  for (const e of [...out, ...inc]) {
    byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function stepTargets(edge: GraphEdge, current: string): string[] {
  if (edge.from === current) {
    return [edge.to];
  }
  if (edge.to === current) {
    return [edge.from];
  }
  return [];
}

function pathKey(path: GraphEdge[]): string {
  return path.map((e) => e.id).join('\0');
}

export function queryPathsBetween(
  scan: ProjectScanResult,
  options: QueryPathsBetweenOptions,
): QueryPathsBetweenResult {
  const fromResolved = resolveGraphNodeTarget(scan, options.from);
  const maxDepth = clampDepth(options.maxDepth);
  const pathLimit = clampPathLimit(options.pathLimit);

  if (fromResolved.status === 'not_found') {
    return {
      fromId: options.from,
      toId: options.to,
      maxDepth,
      paths: [],
      truncated: false,
      error: 'unknown_from',
    };
  }
  if (fromResolved.status === 'ambiguous') {
    return {
      fromId: options.from,
      toId: options.to,
      maxDepth,
      paths: [],
      truncated: false,
      error: 'ambiguous_from',
      ambiguousFrom: fromResolved.matches,
    };
  }

  const toResolved = resolveGraphNodeTarget(scan, options.to);
  if (toResolved.status === 'not_found') {
    return {
      fromId: fromResolved.nodeId,
      toId: options.to,
      maxDepth,
      paths: [],
      truncated: false,
      error: 'unknown_to',
    };
  }
  if (toResolved.status === 'ambiguous') {
    return {
      fromId: fromResolved.nodeId,
      toId: options.to,
      maxDepth,
      paths: [],
      truncated: false,
      error: 'ambiguous_to',
      ambiguousTo: toResolved.matches,
    };
  }

  const fromId = fromResolved.nodeId;
  const toId = toResolved.nodeId;

  if (fromId === toId) {
    return {
      fromId,
      toId,
      maxDepth,
      paths: [{ edges: [] }],
      truncated: false,
    };
  }

  const graph = buildProjectGraph(scan);
  if (!graph.nodes.has(fromId) || !graph.nodes.has(toId)) {
    return {
      fromId,
      toId,
      maxDepth,
      paths: [],
      truncated: false,
      error: !graph.nodes.has(fromId) ? 'unknown_from' : 'unknown_to',
    };
  }

  type QueueItem = { nodeId: string; path: GraphEdge[] };
  const queue: QueueItem[] = [{ nodeId: fromId, path: [] }];
  const paths: GraphPath[] = [];
  const seenKeys = new Set<string>();
  let truncated = false;
  let shortestLen: number | null = null;

  const nodesOnPath = (path: GraphEdge[], start: string): Set<string> => {
    const set = new Set<string>([start]);
    let current = start;
    for (const edge of path) {
      const next = stepTargets(edge, current)[0];
      if (next) {
        set.add(next);
        current = next;
      }
    }
    return set;
  };

  while (queue.length > 0) {
    queue.sort(
      (a, b) =>
        a.path.length - b.path.length ||
        a.nodeId.localeCompare(b.nodeId) ||
        pathKey(a.path).localeCompare(pathKey(b.path)),
    );
    const current = queue.shift()!;
    if (shortestLen !== null && current.path.length > shortestLen) {
      break;
    }
    if (current.path.length > maxDepth) {
      continue;
    }

    if (current.nodeId === toId) {
      shortestLen = current.path.length;
      const key = pathKey(current.path);
      if (!seenKeys.has(key)) {
        if (paths.length >= pathLimit) {
          truncated = true;
          break;
        }
        seenKeys.add(key);
        paths.push({ edges: current.path });
      }
      continue;
    }

    const onPath = nodesOnPath(current.path, fromId);
    const edges = adjacencyBoth(graph, current.nodeId).filter((e) =>
      edgeAllowed(e, options.edgeKinds),
    );

    for (const edge of edges) {
      for (const nextId of stepTargets(edge, current.nodeId)) {
        if (onPath.has(nextId)) {
          continue;
        }
        const nextPath = [...current.path, edge];
        if (nextPath.length > maxDepth) {
          continue;
        }
        queue.push({ nodeId: nextId, path: nextPath });
      }
    }
  }

  paths.sort((a, b) => pathKey(a.edges).localeCompare(pathKey(b.edges)));

  return {
    fromId,
    toId,
    maxDepth,
    paths,
    truncated,
  };
}