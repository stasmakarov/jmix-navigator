import type { ProvenanceConfidence } from '../model/provenance.js';

/** Role bucket for entity slice grouping (module × role). */
export const ENTITY_SLICE_ROLES = [
  'replace',
  'views',
  'menu',
  'beans',
  'table',
  'roles',
  'spi',
] as const;

export type EntitySliceRole = (typeof ENTITY_SLICE_ROLES)[number];

export interface VisualizationProvenance {
  file?: string;
  line?: number;
  confidence?: ProvenanceConfidence;
}

export interface EntitySliceItem {
  id: string;
  label: string;
  kind: string;
  provenance: VisualizationProvenance;
}

export interface EntitySliceModuleGroup {
  moduleId: string;
  moduleName: string;
  role: EntitySliceRole;
  items: EntitySliceItem[];
}

export interface EntitySliceEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  provenance: VisualizationProvenance;
}

export interface EntitySliceByModule {
  entityId: string;
  entityLabel: string;
  groups: EntitySliceModuleGroup[];
  edges: EntitySliceEdge[];
}

export interface GroupedEntityGraphNode {
  id: string;
  label: string;
  moduleId: string;
  moduleName: string;
}

export interface GroupedEntityGraphEdge {
  id: string;
  from: string;
  to: string;
  relation: string;
  crossModule: boolean;
  provenance: VisualizationProvenance;
}

export interface GroupedEntityGraphModuleGroup {
  moduleId: string;
  moduleName: string;
  nodes: GroupedEntityGraphNode[];
}

export interface GroupedEntityGraphStats {
  nodeCount: number;
  edgeCount: number;
  moduleCount: number;
  depth: number;
}

export interface GroupedEntityGraph {
  moduleGroups: GroupedEntityGraphModuleGroup[];
  edges: GroupedEntityGraphEdge[];
  truncated: boolean;
  stats: GroupedEntityGraphStats;
}

export type FocusGraphNodeKind =
  | 'entity'
  | 'view'
  | 'role'
  | 'enum'
  | 'menu-item'
  | 'attribute'
  | 'module'
  | 'bean'
  | 'liquibase-changeset'
  | 'liquibase-changelog'
  | 'liquibase-operation'
  | 'liquibase-table'
  | 'module-group'
  | 'other';

export interface FocusGraphNodeMetadata {
  file?: string;
  line?: number;
  confidence?: ProvenanceConfidence;
  badge?: string;
  subtitle?: string;
}

export interface FocusGraphNode {
  id: string;
  label: string;
  kind: FocusGraphNodeKind;
  module?: string;
  metadata: FocusGraphNodeMetadata;
}

export interface FocusGraphEdgeMetadata {
  confidence?: ProvenanceConfidence;
  file?: string;
  line?: number;
}

export interface FocusGraphEdge {
  id: string;
  source: string;
  target: string;
  directed: boolean;
  relation: string;
  metadata?: FocusGraphEdgeMetadata;
}

export interface FocusGraphStats {
  nodeCount: number;
  edgeCount: number;
  depth: number;
  truncated: boolean;
}

export interface FocusGraph {
  centerId: string;
  nodes: FocusGraphNode[];
  edges: FocusGraphEdge[];
  truncated: boolean;
  stats: FocusGraphStats;
}