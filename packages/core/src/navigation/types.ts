import type { SchemaVersion } from '../model/index.js';

export type UiNavigationEdgeKind = 'navigatesTo' | 'opensDialog' | 'menuOpensView';

export type UiNavigationConfidence = 'explicit' | 'derived' | 'unknown';

export type UiNavigationSourceKind = 'java' | 'xml-action' | 'xml-control' | 'menu';

export interface UiNavigationEvidence {
  file: string;
  line: number;
  snippet: string;
}

export interface UiNavigationEdge {
  id: string;
  kind: UiNavigationEdgeKind;
  fromViewId: string;
  toViewId?: string;
  targetClassFqn?: string;
  targetEntityFqn?: string;
  /** Preserved when the target is a non-literal expression. */
  targetExpression?: string;
  confidence: UiNavigationConfidence;
  sourceKind: UiNavigationSourceKind;
  evidence: UiNavigationEvidence[];
}

export interface UnreachableViewCandidate {
  viewId: string;
  viewNodeId: string;
  reason: string;
}

export interface UiNavigationMap {
  schemaVersion: SchemaVersion;
  edges: UiNavigationEdge[];
  unreachableViewCandidates: UnreachableViewCandidate[];
}

export interface BuildUiNavigationMapOptions {
  /** When true (default), skip ignored paths and strip their evidence. */
  respectCursorIgnore?: boolean;
}

export interface RenderUiNavigationMermaidOptions {
  /** Omit unreachable nodes from the diagram. */
  hideUnreachable?: boolean;
  /** Maximum view nodes rendered (safety cap). */
  maxNodes?: number;
}