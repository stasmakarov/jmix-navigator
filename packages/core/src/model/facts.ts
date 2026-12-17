import type { Provenance } from './provenance.js';

export type RelationKind = 'MANY_TO_ONE' | 'ONE_TO_MANY' | 'ONE_TO_ONE' | 'MANY_TO_MANY';

export interface EntityFact {
  id: string;
  moduleId: string;
  fqn: string;
  entityName?: string;
  javaFile: string;
  provenance: Provenance;
}

export interface AttributeFact {
  id: string;
  entityId: string;
  entityFqn: string;
  name: string;
  javaType: string;
  columnName?: string;
  provenance: Provenance;
}

export interface RelationFact {
  id: string;
  entityId: string;
  attributeId: string;
  kind: RelationKind;
  targetEntityFqn?: string;
  mappedBy?: string;
  composition?: boolean;
  provenance: Provenance;
}

export interface EnumFact {
  id: string;
  moduleId: string;
  fqn: string;
  idType?: string;
  javaFile: string;
  provenance: Provenance;
}

export interface EnumValueFact {
  id: string;
  enumId: string;
  enumFqn: string;
  name: string;
  persistedId?: string | number;
  provenance: Provenance;
}

export interface ViewFact {
  id: string;
  moduleId: string;
  viewId: string;
  controllerFqn?: string;
  descriptorPath?: string;
  route?: string;
  controllerFile?: string;
  descriptorFile?: string;
  provenance: Provenance;
}

export interface ViewDataContainerFact {
  id: string;
  viewId: string;
  containerId: string;
  entityFqn?: string;
  collection: boolean;
  descriptorFile: string;
  provenance: Provenance;
}