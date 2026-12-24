import type { FocusGraph } from 'jmix-navigator/api';

type FocusGraphNode = FocusGraph['nodes'][number];
import {
  type FocusKindBucket,
  DEFAULT_KIND_FILTER,
  focusKindToBucket,
} from './kinds.js';

export interface PoincareGraphPayload {
  nodes: Array<{
    id: string;
    label: string;
    metadata?: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    directed: boolean;
    relation: string;
    metadata?: Record<string, unknown>;
  }>;
  initialFocus: string;
}

export interface AdaptFocusGraphOptions {
  kindFilter?: Record<FocusKindBucket, boolean>;
  /** When the center is filtered out, still keep it visible. */
  preserveCenter?: boolean;
}

function nodeIncluded(
  node: FocusGraphNode,
  filter: Record<FocusKindBucket, boolean>,
  centerId: string,
  preserveCenter: boolean,
): boolean {
  if (preserveCenter && node.id === centerId) {
    return true;
  }
  const bucket = focusKindToBucket(node.kind);
  if (!bucket) {
    return true;
  }
  return filter[bucket] !== false;
}

/**
 * Converts a Jmix focus graph into a Poincaré graph payload with no dangling edges.
 */
export function adaptFocusGraphToPoincare(
  graph: FocusGraph | undefined,
  options: AdaptFocusGraphOptions = {},
): PoincareGraphPayload {
  const filter = { ...DEFAULT_KIND_FILTER, ...options.kindFilter };
  const preserveCenter = options.preserveCenter !== false;
  const centerId = graph?.centerId ?? '';

  if (!graph || graph.nodes.length === 0) {
    return { nodes: [], edges: [], initialFocus: centerId };
  }

  const nodeIds = new Set<string>();
  const nodes: PoincareGraphPayload['nodes'] = [];

  for (const node of graph.nodes) {
    if (!nodeIncluded(node, filter, graph.centerId, preserveCenter)) {
      continue;
    }
    nodeIds.add(node.id);
    nodes.push({
      id: node.id,
      label: node.label,
      metadata: {
        kind: node.kind,
        module: node.module,
        ...node.metadata,
      },
    });
  }

  const edges: PoincareGraphPayload['edges'] = [];
  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) {
      continue;
    }
    edges.push({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      directed: edge.directed,
      relation: edge.relation,
      metadata: edge.metadata ? { ...edge.metadata } : undefined,
    });
  }

  const initialFocus =
    nodeIds.has(graph.centerId) ? graph.centerId : nodes[0]?.id ?? graph.centerId;

  return { nodes, edges, initialFocus };
}