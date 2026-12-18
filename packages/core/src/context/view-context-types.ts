import type { ProvenanceRef } from './entity-card-types.js';
import type {
  EntityCardDiagnosticRow,
  EntityCardMenuLink,
  EntityCardScanIssueRow,
} from './entity-card-types.js';

export type ViewPolicyGrantKind = 'explicit' | 'inherited' | 'wildcard';

export interface ViewContextDataContainerRow {
  containerId: string;
  containerKind: string;
  entityFqn?: string;
  entityId?: string;
  collection: boolean;
  property?: string;
  provenance: ProvenanceRef;
}

export interface ViewContextRolePolicyRow {
  grantKind: ViewPolicyGrantKind;
  viewIds: string[];
  summary: string;
  provenance: ProvenanceRef;
}

export interface ViewContextRoleRow {
  roleId: string;
  code: string;
  roleKind: string;
  fqn: string;
  policies: ViewContextRolePolicyRow[];
  provenance: ProvenanceRef;
}

export interface ViewContextDiagnostics {
  violations: EntityCardDiagnosticRow[];
  unknown: EntityCardDiagnosticRow[];
  parseErrors: EntityCardScanIssueRow[];
  otherGaps: EntityCardScanIssueRow[];
  unresolved: EntityCardScanIssueRow[];
  conflicts: EntityCardScanIssueRow[];
}

export interface ViewContextModel {
  schemaVersion: string;
  viewNodeId: string;
  header: {
    viewId: string;
    route?: string;
    controllerFqn?: string;
    controllerFile?: string;
    controllerPath?: string;
    descriptorPath?: string;
    descriptorFile?: string;
    moduleName?: string;
    orphanDescriptor?: boolean;
    controllerProvenance: ProvenanceRef;
    descriptorProvenance?: ProvenanceRef;
  };
  dataContainers: ViewContextDataContainerRow[];
  roles: ViewContextRoleRow[];
  menuItems: EntityCardMenuLink[];
  diagnostics: ViewContextDiagnostics;
}