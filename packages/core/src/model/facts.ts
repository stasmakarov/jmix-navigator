import type { Provenance } from './provenance.js';

export type RelationKind = 'MANY_TO_ONE' | 'ONE_TO_MANY' | 'ONE_TO_ONE' | 'MANY_TO_MANY';
export type RelationFetch = 'LAZY' | 'EAGER';

/** Scalar project metadata with optional `file:line` provenance. */
export interface ProjectPropertyValue {
  value: string;
  provenance?: Provenance;
}

export interface ProjectRepositoryFact {
  id: string;
  /** Short label (`mavenCentral`, host name, or URL path). */
  label: string;
  url?: string;
  provenance?: Provenance;
}

export interface JmixDependencyFact {
  id: string;
  /** Maven coordinate or Gradle notation (e.g. `io.jmix.flowui:jmix-flowui-starter`). */
  coordinate: string;
  provenance?: Provenance;
}

/** Read-only Gradle / config properties discovered during scan. */
export interface ProjectPropertiesFact {
  projectName: ProjectPropertyValue;
  javaVersion?: ProjectPropertyValue;
  locales: ProjectPropertyValue[];
  repositories: ProjectRepositoryFact[];
  jmixDependencies: JmixDependencyFact[];
  /**
   * Dominant `prefix_` stripped from entity/view tree labels (full IDs unchanged elsewhere).
   */
  entityViewPrefix?: string;
}

export interface EntityInstanceName {
  attributeName: string;
  kind: 'field' | 'method';
  provenance: Provenance;
}

export interface EntityFact {
  id: string;
  moduleId: string;
  package: string;
  fqn: string;
  entityName: string;
  javaFile: string;
  provenance: Provenance;
  tableName?: string;
  superclassRef?: string;
  superclassFqn?: string;
  isMappedSuperclass: boolean;
  isEmbeddable: boolean;
  /** `@JmixEntity` without Jakarta `@Entity` (non-JPA DTO entity). */
  isDtoEntity: boolean;
  instanceName?: EntityInstanceName;
}

export interface AttributeFact {
  id: string;
  entityId: string;
  entityFqn: string;
  name: string;
  javaType: string;
  columnName?: string;
  provenance: Provenance;
  isId?: boolean;
  jmixGeneratedValue?: boolean;
  notNull?: boolean;
  version?: boolean;
  deletedBy?: boolean;
  composition?: boolean;
  transient?: boolean;
  embedded?: boolean;
}

export interface RelationFact {
  id: string;
  entityId: string;
  attributeId: string;
  kind: RelationKind;
  targetEntityRef?: string;
  targetEntityFqn?: string;
  mappedBy?: string;
  fetch?: RelationFetch;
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

export type ViewDataContainerKind =
  | 'instance'
  | 'collection'
  | 'instance-property'
  | 'collection-property'
  | 'keyValueInstance'
  | 'keyValueCollection';

export interface ViewFact {
  id: string;
  moduleId: string;
  viewId: string;
  controllerFqn?: string;
  controllerClassName?: string;
  descriptorPath?: string;
  route?: string;
  routeLayoutFqn?: string;
  entityHintFqn?: string;
  controllerFile?: string;
  descriptorFile?: string;
  /** Controller declaration (Java). */
  provenance: Provenance;
  /** Root `<view>` element when descriptor XML is parsed. */
  descriptorProvenance?: Provenance;
  descriptorTitle?: string;
  /** Synthetic descriptor-only view (no `@ViewController`). */
  orphanDescriptor?: boolean;
}

export interface ViewDataContainerFact {
  id: string;
  viewId: string;
  containerId: string;
  containerKind: ViewDataContainerKind;
  entityClassFqn?: string;
  entityFqn?: string;
  entityId?: string;
  collection: boolean;
  property?: string;
  fetchPlanName?: string;
  descriptorFile: string;
  provenance: Provenance;
}