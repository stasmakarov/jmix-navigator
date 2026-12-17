import type { Provenance } from './provenance.js';

export type ScanGapKind =
  | 'include-build-external'
  | 'include-build-missing'
  | 'unreadable-file'
  | 'parse-error'
  | 'unsupported-construct'
  | 'skipped-path';

export interface ScanGap {
  kind: ScanGapKind;
  message: string;
  path?: string;
  provenance?: Provenance;
}

export type ScanUnresolvedKind =
  | 'broken-reference'
  | 'missing-type'
  | 'missing-resource'
  | 'unresolved-symbol';

export interface UnresolvedReference {
  kind: ScanUnresolvedKind;
  message: string;
  symbol?: string;
  fromPath?: string;
  provenance?: Provenance;
}

export type ScanConflictKind =
  | 'duplicate-entity-name'
  | 'duplicate-view-id'
  | 'duplicate-enum'
  | 'ambiguous-reference';

export interface ScanConflict {
  kind: ScanConflictKind;
  message: string;
  symbol: string;
  nodeIds: string[];
  provenance?: Provenance;
}

export type DiagnosticRuleId = 'missing-message-key' | 'column-not-in-liquibase';

export type DiagnosticSeverity = 'warning' | 'info';

export type DiagnosticStatus = 'violation' | 'unknown';

export interface DiagnosticFinding {
  id: string;
  ruleId: DiagnosticRuleId;
  severity: DiagnosticSeverity;
  status: DiagnosticStatus;
  entityId?: string;
  subject: string;
  message: string;
  provenance: Provenance;
  details?: Record<string, string>;
}