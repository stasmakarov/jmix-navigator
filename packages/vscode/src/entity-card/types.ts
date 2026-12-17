import type { ProvenanceConfidence } from '@jmix-navigator/core';

export interface ProvenanceRef {
  file: string;
  line: number;
  endLine?: number;
  confidence: ProvenanceConfidence;
}

export type EntityKindBadge = 'JPA' | 'Embeddable' | 'DTO' | 'MappedSuperclass';

export interface EntityCardAttributeRow {
  name: string;
  javaType: string;
  columnName?: string;
  flags: string[];
  nullable: boolean;
  provenance: ProvenanceRef;
}

export interface EntityCardRelationRow {
  name: string;
  target: string;
  kind: string;
  mappedBy?: string;
  joinColumn?: string;
  fetch?: string;
  composition: boolean;
  provenance: ProvenanceRef;
}

export type RolePolicyLevel =
  | 'entity'
  | 'entityAttribute'
  | 'view'
  | 'menu'
  | 'jpql'
  | 'predicate'
  | 'specific';

export interface EntityCardRolePolicyRow {
  level: RolePolicyLevel;
  summary: string;
  provenance: ProvenanceRef;
}

export interface EntityCardRoleRow {
  roleId: string;
  code: string;
  roleKind: string;
  fqn: string;
  policies: EntityCardRolePolicyRow[];
  provenance: ProvenanceRef;
}

export interface EntityCardTranslationEntry {
  key: string;
  value: string;
  missingKey?: boolean;
  provenance: ProvenanceRef;
}

export interface EntityCardLocaleGroup {
  locale: string;
  entries: EntityCardTranslationEntry[];
}

export interface EntityCardViewLink {
  viewId: string;
  route?: string;
  controllerFile?: string;
  controllerProvenance?: ProvenanceRef;
  descriptorFile?: string;
  descriptorProvenance?: ProvenanceRef;
  dataContainers: string[];
}

export interface EntityCardLiquibaseLink {
  changelogFile: string;
  changesetLabel: string;
  operationKind: string;
  tableName?: string;
  provenance: ProvenanceRef;
}

export interface EntityCardMenuLink {
  title: string;
  itemId: string;
  viewId?: string;
  provenance: ProvenanceRef;
}

export interface EntityCardDiagnosticRow {
  ruleId?: string;
  subject: string;
  message: string;
  status?: string;
  provenance?: ProvenanceRef;
}

export interface EntityCardScanIssueRow {
  kind: string;
  message: string;
  symbol?: string;
  provenance?: ProvenanceRef;
  path?: string;
}

export interface EntityCardDiagnostics {
  violations: EntityCardDiagnosticRow[];
  unknown: EntityCardDiagnosticRow[];
  parseErrors: EntityCardScanIssueRow[];
  otherGaps: EntityCardScanIssueRow[];
  unresolved: EntityCardScanIssueRow[];
  conflicts: EntityCardScanIssueRow[];
}

export interface EntityCardModel {
  schemaVersion: string;
  entityId: string;
  header: {
    displayName: string;
    fqn: string;
    kind: EntityKindBadge;
    tableName?: string;
    superclassFqn?: string;
    moduleName?: string;
    javaFile: string;
    provenance: ProvenanceRef;
  };
  attributes: EntityCardAttributeRow[];
  relations: EntityCardRelationRow[];
  roles: EntityCardRoleRow[];
  translations: EntityCardLocaleGroup[];
  whereItLives: {
    views: EntityCardViewLink[];
    liquibase: EntityCardLiquibaseLink[];
    menuItems: EntityCardMenuLink[];
  };
  diagnostics: EntityCardDiagnostics;
}