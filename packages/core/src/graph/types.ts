import type { ProvenanceConfidence } from '../model/provenance.js';

export const GRAPH_EDGE_KINDS = [
  'extends',
  'relatesTo',
  'lists',
  'reads',
  'edits',
  'uses',
  'grants',
  'opens',
] as const;

export type GraphEdgeKind = (typeof GRAPH_EDGE_KINDS)[number];

export type GraphNodeKind =
  | 'entity'
  | 'view'
  | 'role'
  | 'enum'
  | 'menu-item'
  | 'attribute';

export type GraphResolutionStatus = 'resolved' | 'unresolved' | 'ambiguous' | 'inferred';

export interface GraphSourceRange {
  line: number;
  column?: number;
  endLine?: number;
}

export interface GraphSourceRef {
  file: string;
  range: GraphSourceRange;
}

/** Provenance carried on graph nodes and edges in MCP answers. */
export interface GraphProvenance {
  source: GraphSourceRef;
  extractor: string;
  confidence: ProvenanceConfidence;
  resolution?: GraphResolutionStatus;
}

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  module?: string;
  provenance: GraphProvenance;
}

export interface GraphEdge {
  id: string;
  kind: GraphEdgeKind;
  from: string;
  to: string;
  provenance: GraphProvenance;
}

export type GraphDirection = 'in' | 'out' | 'both';