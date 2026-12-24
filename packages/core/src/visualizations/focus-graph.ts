import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { resolveGraphNodeTarget } from '../graph/resolve-graph-node.js';
import type { ProvenanceConfidence } from '../model/provenance.js';
import type { ProjectScanResult } from '../model/index.js';
import type { AdjacencyNode } from './focus-adjacency.js';
import { moduleNameForId } from '../queries/module-for-path.js';

import {
  buildFocusAdjacency,
  resolveFocusCenter,
  wildcardRoleHidden,
  type AdjacencyEdge,
} from './focus-adjacency.js';
import { clampDepth, clampPositive, throwIfAborted } from './limits.js';
import type { FocusGraph, FocusGraphEdge, FocusGraphNode } from './types.js';

export interface BuildFocusGraphOptions {
  depth?: number;
  maxNodes?: number;
  maxEdges?: number;
  excludeWildcardRoles?: boolean;
  maxNeighborsPerGroup?: number;
  workspaceRoot?: string;
  respectCursorIgnore?: boolean;
  signal?: AbortSignal;
}

function nodeMatchesIgnore(
  node: FocusGraphNode,
  respectIgnore: boolean,
  root: string,
): boolean {
  if (!respectIgnore || !node.metadata.file) {
    return false;
  }
  const rules = loadCursorIgnoreRules(root);
  if (!rules) {
    return false;
  }
  return isPathIgnored(node.metadata.file, rules);
}

function toFocusNode(adjNode: AdjacencyNode, scan: ProjectScanResult): FocusGraphNode {
  return {
    id: adjNode.id,
    label: adjNode.label,
    kind: adjNode.kind,
    module: adjNode.moduleId ? moduleNameForId(adjNode.moduleId, scan.modules) : undefined,
    metadata: {
      file: adjNode.file,
      line: adjNode.line,
      confidence: adjNode.confidence,
      badge: adjNode.badge,
      subtitle: adjNode.subtitle,
    },
  };
}

function toFocusEdge(edge: AdjacencyEdge): FocusGraphEdge {
  return {
    id: edge.id,
    source: edge.from,
    target: edge.to,
    directed: edge.directed,
    relation: edge.relation,
    metadata:
      edge.file || edge.confidence
        ? {
            file: edge.file,
            line: edge.line,
            confidence: edge.confidence as ProvenanceConfidence | undefined,
          }
        : undefined,
  };
}

function neighborEdges(
  adj: ReturnType<typeof buildFocusAdjacency>,
  nodeId: string,
): AdjacencyEdge[] {
  const out = adj.outgoing.get(nodeId) ?? [];
  const inc = adj.incoming.get(nodeId) ?? [];
  const byId = new Map<string, AdjacencyEdge>();
  for (const e of [...out, ...inc]) {
    byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function groupKeyForNeighbor(adj: ReturnType<typeof buildFocusAdjacency>, nodeId: string): string {
  const node = adj.nodes.get(nodeId);
  const kind = node?.kind ?? 'other';
  const mod = node?.moduleId ?? '_';
  return `${mod}:${kind}`;
}

function applyHubCap(
  candidates: string[],
  adj: ReturnType<typeof buildFocusAdjacency>,
  maxPerGroup: number | undefined,
): string[] {
  if (!maxPerGroup || maxPerGroup < 1) {
    return candidates;
  }
  const grouped = new Map<string, string[]>();
  for (const id of candidates) {
    const gk = groupKeyForNeighbor(adj, id);
    const list = grouped.get(gk) ?? [];
    list.push(id);
    grouped.set(gk, list);
  }
  const out: string[] = [];
  for (const [, list] of [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    out.push(...list.sort((a, b) => a.localeCompare(b)).slice(0, maxPerGroup));
  }
  return out;
}

export type BuildFocusGraphResult =
  | { status: 'ok'; graph: FocusGraph }
  | { status: 'not_found' }
  | { status: 'ambiguous'; matches: string[] };

export function buildFocusGraph(
  model: ProjectScanResult,
  centerId: string,
  options: BuildFocusGraphOptions = {},
): BuildFocusGraphResult {
  const depth = clampDepth(options.depth, 1, 3);
  const maxNodes = clampPositive(options.maxNodes, 80);
  const maxEdges = clampPositive(options.maxEdges, 160);
  const excludeWildcardRoles = options.excludeWildcardRoles ?? true;
  const respectIgnore = options.respectCursorIgnore ?? true;
  const root = options.workspaceRoot ?? model.workspaceRoot;

  const adj = buildFocusAdjacency(model);

  let resolvedCenter = resolveFocusCenter(model, centerId);
  if (!resolvedCenter) {
    const graphResolved = resolveGraphNodeTarget(model, centerId);
    if (graphResolved.status === 'not_found') {
      return { status: 'not_found' };
    }
    if (graphResolved.status === 'ambiguous') {
      return { status: 'ambiguous', matches: graphResolved.matches.map((m) => m.nodeId) };
    }
    resolvedCenter = adj.nodes.get(graphResolved.nodeId);
    if (!resolvedCenter) {
      return { status: 'not_found' };
    }
  }

  const center = resolvedCenter.id;
  const nodeMap = new Map<string, FocusGraphNode>();
  const edgeMap = new Map<string, FocusGraphEdge>();
  let truncated = false;

  const centerNode = toFocusNode(resolvedCenter, model);
  if (nodeMatchesIgnore(centerNode, respectIgnore, root)) {
    return {
      status: 'ok',
      graph: {
        centerId: center,
        nodes: [],
        edges: [],
        truncated: false,
        stats: {
          nodeCount: 0,
          edgeCount: 0,
          depth,
          truncated: false,
        },
      },
    };
  }
  nodeMap.set(center, centerNode);

  let frontier = [center];
  const visited = new Set<string>([center]);

  for (let hop = 0; hop < depth && frontier.length > 0; hop++) {
    throwIfAborted(options.signal);
    const nextFrontier: string[] = [];
    for (const current of [...frontier].sort()) {
      let neighbors = neighborEdges(adj, current).flatMap((e) =>
        e.from === current ? [e.to] : e.to === current ? [e.from] : [],
      );
      neighbors = [...new Set(neighbors)].sort();
      neighbors = applyHubCap(neighbors, adj, options.maxNeighborsPerGroup);

      for (const edge of neighborEdges(adj, current)) {
        if (excludeWildcardRoles) {
          if (wildcardRoleHidden(model, edge.from) || wildcardRoleHidden(model, edge.to)) {
            continue;
          }
        }
        const endIds = new Set([edge.from, edge.to]);
        if (!endIds.has(current)) {
          continue;
        }
        if (nodeMap.has(edge.from) || nodeMap.has(edge.to) || nodeMap.size < maxNodes) {
          edgeMap.set(edge.id, toFocusEdge(edge));
        }
        if (edgeMap.size > maxEdges) {
          truncated = true;
          break;
        }
      }
      if (truncated) {
        break;
      }

      for (const nid of neighbors) {
        if (visited.has(nid)) {
          continue;
        }
        if (excludeWildcardRoles && nid.startsWith('role:') && wildcardRoleHidden(model, nid)) {
          continue;
        }
        const rawNode = adj.nodes.get(nid);
        if (!rawNode) {
          continue;
        }
        const fgNode = toFocusNode(rawNode, model);
        if (nodeMatchesIgnore(fgNode, respectIgnore, root)) {
          continue;
        }
        if (nodeMap.size >= maxNodes) {
          truncated = true;
          continue;
        }
        visited.add(nid);
        nodeMap.set(nid, fgNode);
        nextFrontier.push(nid);
      }
      if (truncated) {
        break;
      }
    }
    if (truncated) {
      break;
    }
    frontier = nextFrontier;
  }

  const nodeIds = new Set(nodeMap.keys());
  const edges = [...edgeMap.values()]
    .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (edges.length > maxEdges) {
    truncated = true;
  }

  const nodes = [...nodeMap.values()].sort((a, b) => a.id.localeCompare(b.id));
  const finalEdges = edges.slice(0, maxEdges);

  return {
    status: 'ok',
    graph: {
      centerId: center,
      nodes,
      edges: finalEdges,
      truncated,
      stats: {
        nodeCount: nodes.length,
        edgeCount: finalEdges.length,
        depth,
        truncated,
      },
    },
  };
}