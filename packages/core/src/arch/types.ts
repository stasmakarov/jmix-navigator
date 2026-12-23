import type { ProjectScanResult } from '../model/index.js';
import type { ModuleMapResult } from '../modules/types.js';

/** Supported `jmix-navigator.yml` schema versions. */
export const ARCH_CONFIG_SCHEMA_VERSION = 1 as const;

export type ArchConfigSchemaVersion = typeof ARCH_CONFIG_SCHEMA_VERSION;

export type ArchModuleLayer =
  | 'core'
  | 'flowui'
  | 'integration'
  | 'starter'
  | 'app'
  | 'unknown';

export interface ArchModuleEntry {
  root: string;
  layer: ArchModuleLayer;
  buildId?: string;
  projectId?: string;
}

export interface ArchContextEntry {
  modules?: string[];
  packages?: string[];
  docs?: string[];
  publicServices?: string[];
}

export type ArchDependencySeverity = 'error' | 'warning' | 'info';

export interface ArchForbiddenDependencyRule {
  from: string;
  to: string;
  severity?: ArchDependencySeverity;
}

export type ArchContextAccessMode = 'publicServicesOnly' | string;

export interface ArchSuppression {
  rule: string;
  scope: string;
  reason: string;
}

export interface ArchRulesConfig {
  forbiddenDependencies?: ArchForbiddenDependencyRule[];
  contextAccess?: ArchContextAccessMode;
  enabledRules?: string[];
  suppressions?: ArchSuppression[];
}

export interface ArchConfig {
  schemaVersion: ArchConfigSchemaVersion;
  preset?: string;
  modules: Record<string, ArchModuleEntry>;
  contexts: Record<string, ArchContextEntry>;
  rules: ArchRulesConfig;
}

export type ArchConfigDiagnosticCode =
  | 'invalid-schema-version'
  | 'missing-required-field'
  | 'invalid-field-type'
  | 'forbidden-yaml-feature'
  | 'invalid-module-root'
  | 'unknown-module-root'
  | 'ambiguous-module-root'
  | 'duplicate-module-root'
  | 'config-outside-workspace'
  | 'invalid-package-glob'
  | 'invalid-docs-path'
  | 'cursorignore-docs-path'
  | 'invalid-suppression'
  | 'invalid-forbidden-dependency'
  | 'unknown-arch-module'
  | 'context-package-overlap'
  | 'legacy-feature-groups-ignored';

export interface ArchConfigDiagnostic {
  code: ArchConfigDiagnosticCode;
  message: string;
  /** Workspace-relative POSIX path to the config file. */
  file: string;
  /** 1-based line in {@link file}, when known. */
  line?: number;
  /** Optional YAML key path (e.g. `contexts.orders.packages`). */
  path?: string;
}

export interface ParsedArchConfig {
  config?: ArchConfig;
  diagnostics: ArchConfigDiagnostic[];
  /** Raw YAML text when parsed from a file (for line attribution). */
  sourceText?: string;
  /** Workspace-relative path to `jmix-navigator.yml`. */
  configPath: string;
}

/**
 * Legacy VS Code setting `jmixNavigator.featureGroups`: business group name → package prefixes.
 * Values may be scoped per Gradle module id in extended forms; bare string arrays are global prefixes.
 */
export type LegacyFeatureGroups = Record<string, string[] | Record<string, string[]>>;

export interface ContextConfigPrecedenceResult {
  /** Authoritative source for feature/context grouping. */
  authoritative: 'jmix-navigator.yml' | 'legacy-feature-groups' | 'none';
  diagnostics: ArchConfigDiagnostic[];
  /** When legacy groups were dropped due to arch config, a YAML snippet to migrate contexts. */
  migrationPreviewYaml?: string;
  effectiveFeatureGroups: LegacyFeatureGroups;
}

export type OwnershipNodeKind =
  | 'entity'
  | 'view'
  | 'bean'
  | 'enum'
  | 'role'
  | 'liquibase-changelog'
  | 'liquibase-changeset'
  | 'message-bundle'
  | 'message-entry'
  | 'menu'
  | 'menu-item'
  | 'project-file'
  | 'data-repository'
  | 'fragment';

export interface OwnershipNodeRef {
  nodeId: string;
  kind: OwnershipNodeKind;
  /** Primary repo-relative path for navigation. */
  path?: string;
  packageName?: string;
  gradleModuleId: string;
}

export interface OwnershipAssignment {
  node: OwnershipNodeRef;
  archModuleId?: string;
  contextId?: string;
}

export interface OwnershipAmbiguity {
  node: OwnershipNodeRef;
  contextIds: string[];
  message: string;
}

export interface OwnershipIndex {
  moduleOwner: Record<string, string>;
  contextOwner: Record<string, string>;
  ambiguous: OwnershipAmbiguity[];
  unassigned: OwnershipNodeRef[];
  /** Nodes explicitly tagged as shared/common (package segment `common` or unmapped kernel). */
  common: OwnershipNodeRef[];
  assignments: OwnershipAssignment[];
}

export interface InferredArchConfigDraft {
  inferred: true;
  config: ArchConfig;
  yaml: string;
  notes: string[];
}

/** Alias used in architecture APIs — identical to {@link ProjectScanResult}. */
export type ProjectModel = ProjectScanResult;

export interface GenerateArchConfigDraftInput {
  workspaceRoot: string;
  moduleMap: ModuleMapResult;
  model: ProjectModel;
}

export const BP_RULE_IDS = [
  'BP-01',
  'BP-02',
  'BP-03',
  'BP-04',
  'BP-05',
  'BP-06',
  'BP-07',
  'BP-08',
  'BP-09',
  'BP-10',
] as const;

export type BpRuleId = (typeof BP_RULE_IDS)[number];

export type BpSeverity = 'error' | 'warning' | 'info';

export interface BpEvidence {
  file: string;
  line: number;
}

export interface ArchitectureBpFinding {
  ruleId: BpRuleId;
  severity: BpSeverity;
  message: string;
  evidence: BpEvidence[];
  suggestedNextStep: string;
  /** Optional scope key used for suppressions (package prefix, arch module id, etc.). */
  scope?: string;
  suppressionReason?: string;
}

export interface ArchitectureDiagnosticsResult {
  findings: ArchitectureBpFinding[];
  suppressed: ArchitectureBpFinding[];
}

export interface JmixModuleAnnotationFact {
  gradleModuleId: string;
  jmixModuleId: string;
  dependsOnConfigFqns: string[];
  allModules: boolean;
  file: string;
  line: number;
}

export interface ComponentScanFact {
  basePackages: string[];
  file: string;
  line: number;
  gradleModuleId: string;
}

export interface PropertySourceFact {
  name?: string;
  locations: string[];
  file: string;
  line: number;
  gradleModuleId: string;
}

export type StarterActivationKind =
  | 'auto-configuration-imports'
  | 'auto-configuration'
  | 'import';

export interface StarterActivationFact {
  kind: StarterActivationKind;
  /** Imported configuration class FQN or imports file relative path. */
  target: string;
  file: string;
  line: number;
  gradleModuleId: string;
}

export interface ArchitectureGraphEdge {
  from: string;
  to: string;
  evidence: BpEvidence[];
}

export interface PackageImportGraphEdge {
  from: string;
  to: string;
  importedPackage: string;
  resolution: 'resolved' | 'unknown';
  evidence: BpEvidence[];
}

export interface ArchitectureFacts {
  jmixModuleAnnotations: JmixModuleAnnotationFact[];
  componentScans: ComponentScanFact[];
  propertySources: PropertySourceFact[];
  starterActivations: StarterActivationFact[];
  compileGraph: ArchitectureGraphEdge[];
  jmixModuleGraph: ArchitectureGraphEdge[];
  packageImportGraph: PackageImportGraphEdge[];
}

export interface CollectArchitectureFactsOptions {
  respectCursorIgnore?: boolean;
}

export interface RunArchitectureDiagnosticsOptions {
  /** When set, only these rules run (overrides config enabledRules). */
  enabledRules?: string[];
  respectCursorIgnore?: boolean;
  /** Treat architecture checks as opted-in even without jmix-navigator.yml (still needs enabledRules unless config exists). */
  force?: boolean;
}