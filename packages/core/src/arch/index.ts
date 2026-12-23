export {
  ARCH_CONFIG_FILE_NAME,
  parseArchConfigYaml,
  readArchConfigFromWorkspace,
  resolveContextConfigPrecedence,
  type ParseArchConfigOptions,
} from './parse-arch-config.js';
export { buildOwnershipIndex } from './ownership-index.js';
export { generateArchConfigDraft } from './auto-draft.js';
export {
  isValidJavaPackageGlob,
  packageMatchesGlob,
  packageGlobsMayOverlap,
} from './package-glob.js';
export {
  isRealPathInsideWorkspace,
  validateDocsPath,
  validateWorkspaceRelativePosixPath,
  type PathValidationResult,
} from './path-validation.js';
export { TECHNICAL_PACKAGE_SEGMENTS } from './technical-packages.js';
export {
  ARCH_CONFIG_SCHEMA_VERSION,
  type ArchConfig,
  type ArchConfigDiagnostic,
  type ArchConfigDiagnosticCode,
  type ArchConfigSchemaVersion,
  type ArchContextEntry,
  type ArchForbiddenDependencyRule,
  type ArchModuleEntry,
  type ArchModuleLayer,
  type ArchRulesConfig,
  type ArchSuppression,
  type ContextConfigPrecedenceResult,
  type GenerateArchConfigDraftInput,
  type InferredArchConfigDraft,
  type LegacyFeatureGroups,
  type OwnershipAmbiguity,
  type OwnershipAssignment,
  type OwnershipIndex,
  type OwnershipNodeKind,
  type OwnershipNodeRef,
  type ParsedArchConfig,
  type ProjectModel,
} from './types.js';