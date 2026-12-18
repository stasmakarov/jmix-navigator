import { isPathIgnored, loadCursorIgnoreRules, type CursorIgnoreRules } from '../context/cursorignore.js';

import type { GraphEdge, GraphNode, GraphProvenance } from './types.js';

function rulesFor(workspaceRoot?: string): CursorIgnoreRules | null {
  if (!workspaceRoot) {
    return null;
  }
  return loadCursorIgnoreRules(workspaceRoot) ?? null;
}

function sourceIgnored(provenance: GraphProvenance, rules: CursorIgnoreRules): boolean {
  const file = provenance.source?.file;
  return Boolean(file && isPathIgnored(file, rules));
}

export function filterGraphNodesAndEdges(
  nodes: GraphNode[],
  edges: GraphEdge[],
  workspaceRoot?: string,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const rules = rulesFor(workspaceRoot);
  if (!rules) {
    return { nodes, edges };
  }

  const keptNodes = nodes.filter((n) => !sourceIgnored(n.provenance, rules));
  const keptIds = new Set(keptNodes.map((n) => n.id));
  const keptEdges = edges.filter(
    (e) =>
      !sourceIgnored(e.provenance, rules) &&
      keptIds.has(e.from) &&
      keptIds.has(e.to),
  );

  return {
    nodes: keptNodes,
    edges: keptEdges,
  };
}

export function isGraphNodeExportable(
  nodeId: string,
  nodes: Map<string, GraphNode>,
  workspaceRoot?: string,
): boolean {
  const node = nodes.get(nodeId);
  if (!node) {
    return false;
  }
  return filterGraphNodesAndEdges([node], [], workspaceRoot).nodes.length === 1;
}

export function filterGraphPathsForExport(
  paths: Array<{ edges: GraphEdge[] }>,
  nodes: GraphNode[],
  workspaceRoot?: string,
  endpoints?: { fromId: string; toId: string },
): Array<{ edges: GraphEdge[] }> {
  const allEdges = paths.flatMap((p) => p.edges);
  const { edges: keptEdges } = filterGraphNodesAndEdges(nodes, allEdges, workspaceRoot);
  const keptIds = new Set(keptEdges.map((e) => e.id));
  const sameNodePath =
    endpoints !== undefined && endpoints.fromId === endpoints.toId;
  return paths
    .map((p) => ({ edges: p.edges.filter((e) => keptIds.has(e.id)) }))
    .filter((p, i) => {
      const original = paths[i]!;
      if (original.edges.length === 0) {
        return sameNodePath;
      }
      return p.edges.length > 0;
    });
}