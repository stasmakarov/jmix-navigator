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

export interface AddOnArtifactFact {
  coordinate: string;
  variant: string;
  configuration?: string;
  provenance: Provenance;
}

export type AddOnKind = 'framework' | 'addon' | 'third-party';

export interface AddOnFact {
  id: string;
  key: string;
  displayName: string;
  kind: AddOnKind;
  artifacts: AddOnArtifactFact[];
  provenance: Provenance;
}

export interface ProjectFileFact {
  id: string;
  path: string;
  moduleId: string;
  /** Theme folder name for style files. */
  group?: string;
  provenance: Provenance;
}

export interface DataStoreFact {
  id: string;
  name: string;
  displayName: string;
  liquibaseChangelogId?: string;
  moduleId?: string;
  provenance: Provenance;
}

export interface DataRepositoryFact {
  id: string;
  name: string;
  fqn: string;
  packageName: string;
  entityClassName: string;
  entityId?: string;
  idType: string;
  moduleId: string;
  provenance: Provenance;
}

export interface FragmentFact {
  id: string;
  name: string;
  fqn: string;
  descriptorPath?: string;
  controllerPath: string;
  moduleId: string;
  provenance: Provenance;
}

export type BeanStereotype =
  | 'service'
  | 'component'
  | 'repository'
  | 'configuration'
  | 'application'
  | 'controller'
  | 'rest-controller';

export interface BeanFact {
  id: string;
  name: string;
  fqn: string;
  packageName: string;
  stereotype: BeanStereotype;
  beanName?: string;
  /** Spring `@Profile` expressions (class or enclosing type for `@Bean` methods). */
  profileExpressions?: string[];
  /** Set when the bean is a `@Bean` factory method on a configuration class. */
  beanMethod?: string;
  referencedEntityIds: string[];
  entityRefConfidence?: 'heuristic';
  moduleId: string;
  provenance: Provenance;
}

export interface EndpointRouteFact {
  httpMethod?: string;
  path: string;
  methodName: string;
  /** Method return type as written in source (e.g. `ResponseEntity<?>`). */
  returnType?: string;
  provenance: Provenance;
}

export interface EndpointFact {
  id: string;
  name: string;
  fqn: string;
  moduleId: string;
  basePath?: string;
  routes: EndpointRouteFact[];
  provenance: Provenance;
}

/** Read-only Gradle / config properties discovered during scan. */
export interface ProjectPropertiesFact {
  projectName: ProjectPropertyValue;
  javaVersion?: ProjectPropertyValue;
  locales: ProjectPropertyValue[];
  repositories: ProjectRepositoryFact[];
  jmixDependencies: JmixDependencyFact[];
  addOns: AddOnFact[];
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
  /** JPA mapping forbids SQL NULL (`@Column(nullable = false)`, `optional = false`, …). */
  jpaNotNullable?: boolean;
  version?: boolean;
  deletedBy?: boolean;
  composition?: boolean;
  transient?: boolean;
  embedded?: boolean;
  /** Enum type from getter/setter when the field stores an enum id (`String`, `Integer`, …). */
  enumTypeFqn?: string;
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
  /** `@LookupComponent` value when the controller can be used as a lookup. */
  lookupComponentId?: string;
  /** Inferred from `Standard*View` superclass when entity hint is resolved from generics. */
  standardViewKind?: 'list' | 'detail' | 'read';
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

export type RoleKind = 'resource' | 'row-level';

export interface RoleFact {
  id: string;
  roleKind: RoleKind;
  code?: string;
  /** Unresolved `code = …` member when it differs from {@link code} (e.g. `ROLE_CODE`). */
  codeExpression?: string;
  name?: string;
  scope?: string;
  fqn: string;
  moduleId: string;
  javaFile: string;
  provenance: Provenance;
}

export interface RoleEntityPolicyFact {
  id: string;
  roleId: string;
  entityClassRef?: string;
  entityNameRef?: string;
  entityId?: string;
  entityFqn?: string;
  actions: string[];
  wildcardEntity?: boolean;
  provenance: Provenance;
}

export interface RoleEntityAttributePolicyFact {
  id: string;
  roleId: string;
  entityClassRef?: string;
  entityNameRef?: string;
  entityId?: string;
  entityFqn?: string;
  attributes: string[];
  action?: string;
  wildcardAttributes?: boolean;
  wildcardEntity?: boolean;
  provenance: Provenance;
}

export interface RoleViewPolicyFact {
  id: string;
  roleId: string;
  viewIds: string[];
  resolvedViewIds: string[];
  wildcardViews?: boolean;
  provenance: Provenance;
}

export interface RoleMenuPolicyFact {
  id: string;
  roleId: string;
  menuIds: string[];
  resolvedMenuItemIds: string[];
  wildcardMenus?: boolean;
  provenance: Provenance;
}

export interface RoleSpecificPolicyFact {
  id: string;
  roleId: string;
  resources: string[];
  provenance: Provenance;
}

export interface RoleJpqlRowLevelPolicyFact {
  id: string;
  roleId: string;
  entityClassRef?: string;
  entityId?: string;
  entityFqn?: string;
  whereClause?: string;
  joinClause?: string;
  provenance: Provenance;
}

export interface RolePredicateRowLevelPolicyFact {
  id: string;
  roleId: string;
  entityClassRef?: string;
  entityId?: string;
  entityFqn?: string;
  actions: string[];
  predicateMethod?: string;
  provenance: Provenance;
}

export type LiquibaseOperationKind =
  | 'createTable'
  | 'addColumn'
  | 'dropColumn'
  | 'renameColumn'
  | 'modifyDataType'
  | 'addForeignKeyConstraint'
  | 'dropTable'
  | 'renameTable'
  | 'createIndex'
  | 'dropIndex'
  | 'custom'
  | 'sql'
  | 'other';

export interface LiquibaseIncludeRef {
  path: string;
  relativeToChangelogFile?: boolean;
  resolvedFile?: string;
  provenance: Provenance;
}

export interface LiquibaseChangelogFact {
  id: string;
  moduleId: string;
  file: string;
  includes: LiquibaseIncludeRef[];
  provenance: Provenance;
}

export interface LiquibaseChangesetFact {
  id: string;
  changelogId: string;
  changesetId: string;
  author: string;
  file: string;
  line: number;
  moduleId: string;
  provenance: Provenance;
}

export interface LiquibaseOperationFact {
  id: string;
  changesetFactId: string;
  kind: LiquibaseOperationKind;
  tableName?: string;
  columnNames?: string[];
  columnRename?: { from: string; to: string };
  tableRename?: { from: string; to: string };
  entityId?: string;
  tableLinkConfidence?: 'explicit' | 'derived';
  provenance: Provenance;
  rawTag?: string;
}

export interface MessageBundleFact {
  id: string;
  moduleId: string;
  file: string;
  locale: string;
  logicalName: string;
  packagePrefix?: string;
  provenance: Provenance;
}

export interface MessageEntryFact {
  id: string;
  bundleId: string;
  locale: string;
  key: string;
  value: string;
  file: string;
  line: number;
  moduleId: string;
  packagePrefix?: string;
  provenance: Provenance;
}

export type MenuItemKind = 'menu' | 'item' | 'separator';

export interface MenuFact {
  id: string;
  moduleId: string;
  file: string;
  provenance: Provenance;
}

export interface MenuItemFact {
  id: string;
  menuConfigId: string;
  menuItemKind: MenuItemKind;
  itemId: string;
  parentItemId?: string;
  orderIndex: number;
  viewId?: string;
  resolvedViewId?: string;
  title?: string;
  messageKey?: string;
  provenance: Provenance;
}