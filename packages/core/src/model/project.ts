import type {
  AttributeFact,
  BeanFact,
  DataRepositoryFact,
  DataStoreFact,
  EndpointFact,
  EntityFact,
  EnumFact,
  EnumValueFact,
  FragmentFact,
  LiquibaseChangelogFact,
  LiquibaseChangesetFact,
  LiquibaseOperationFact,
  MenuFact,
  MenuItemFact,
  MessageBundleFact,
  MessageEntryFact,
  ProjectFileFact,
  ProjectPropertiesFact,
  RelationFact,
  RoleEntityAttributePolicyFact,
  RoleEntityPolicyFact,
  RoleFact,
  RoleJpqlRowLevelPolicyFact,
  RoleMenuPolicyFact,
  RolePredicateRowLevelPolicyFact,
  RoleSpecificPolicyFact,
  RoleViewPolicyFact,
  ViewDataContainerFact,
  ViewFact,
} from './facts.js';
import type { DiagnosticFinding, ScanConflict, ScanGap, UnresolvedReference } from './issues.js';
import type { Provenance } from './provenance.js';
import type { SchemaVersion } from './schema.js';

export interface JmixProjectInfo {
  isJmixProject: boolean;
  jmixVersion?: string;
  /** Where Jmix was detected (plugin id, BOM, dependency, catalog, etc.). */
  provenance: Provenance[];
}

export interface DiscoveredFiles {
  javaFiles: string[];
  xmlResources: string[];
  viewXmlFiles: string[];
  liquibaseFiles: string[];
  messageBundles: string[];
  menuXmlFiles: string[];
}

export interface GradleModuleInfo {
  id: string;
  /** Gradle project path (`:` root, `:app`, `:core:api`, …). */
  projectPath: string;
  /** Short name derived from `projectPath` (used in `module:<name>` ids). */
  name: string;
  /** Repo-relative POSIX directory of this Gradle project. */
  directory: string;
  /** Repo-relative POSIX path to `build.gradle` / `build.gradle.kts` when present. */
  buildFile?: string;
  /** Repo-relative POSIX root of the composite build / settings tree owning this module. */
  buildRoot: string;
  /**
   * Nested composite `includeBuild` roots (repo-relative POSIX) omitted when walking
   * sources for this module — they are scanned under their own Gradle builds.
   */
  sourceDiscoveryExcludes?: string[];
  discoveredFiles: DiscoveredFiles;
}

export interface ProjectFacts {
  schemaVersion: SchemaVersion;
  /** Absolute filesystem path to the scanned workspace root. */
  workspaceRoot: string;
  jmix: JmixProjectInfo;
  /** Gradle / application metadata (present when `jmix.isJmixProject`). */
  projectProperties?: ProjectPropertiesFact;
  modules: GradleModuleInfo[];
  entities: EntityFact[];
  attributes: AttributeFact[];
  relations: RelationFact[];
  enums: EnumFact[];
  enumValues: EnumValueFact[];
  views: ViewFact[];
  viewDataContainers: ViewDataContainerFact[];
  roles: RoleFact[];
  roleEntityPolicies: RoleEntityPolicyFact[];
  roleEntityAttributePolicies: RoleEntityAttributePolicyFact[];
  roleViewPolicies: RoleViewPolicyFact[];
  roleMenuPolicies: RoleMenuPolicyFact[];
  roleSpecificPolicies: RoleSpecificPolicyFact[];
  roleJpqlPolicies: RoleJpqlRowLevelPolicyFact[];
  rolePredicatePolicies: RolePredicateRowLevelPolicyFact[];
  liquibaseChangelogs: LiquibaseChangelogFact[];
  liquibaseChangesets: LiquibaseChangesetFact[];
  liquibaseOperations: LiquibaseOperationFact[];
  messageBundles: MessageBundleFact[];
  messageEntries: MessageEntryFact[];
  menus: MenuFact[];
  menuItems: MenuItemFact[];
  dataRepositories: DataRepositoryFact[];
  fragments: FragmentFact[];
  beans: BeanFact[];
  endpoints: EndpointFact[];
  dataStores: DataStoreFact[];
  buildScripts: ProjectFileFact[];
  configurationFiles: ProjectFileFact[];
  styleFiles: ProjectFileFact[];
  deploymentFiles: ProjectFileFact[];
  gaps: ScanGap[];
  unresolved: UnresolvedReference[];
  conflicts: ScanConflict[];
  diagnostics: DiagnosticFinding[];
}

/** Alias used by discovery pipeline and host adapters. */
export type ProjectScanResult = ProjectFacts;