export { toPosixPath, toRepoRelativePath, isPathInsideWorkspace } from './paths.js';
export { analyzeTextForJmix, detectJmixProject, collectJmixCandidateFiles } from './jmix-detector.js';
export {
  parseIncludeBuilds,
  parseIncludeProjects,
  normalizeGradleProjectPath,
  defaultProjectDirectory,
} from './gradle-parse.js';
export { discoverGradleModules, type GradleDiscoveryResult } from './gradle-modules.js';
export { discoverModuleSourceFiles, emptyDiscoveredFiles } from './file-discovery.js';
export { scanProject } from './scan-project.js';
export { assembleProject, type AssembleProjectInput } from './assemble-project.js';
export {
  ProjectIndex,
  createProjectSession,
} from './project-index.js';
export {
  extractProjectProperties,
  parseJavaVersionFromBuild,
  parseJmixDependenciesFromBuild,
  parseProjectNameFromSettings,
  parseRepositoriesFromGradle,
  parseLocalesFromApplicationConfig,
  localesFromMessageBundles,
} from './extract-project-properties.js';
export { detectDominantIdPrefix, stripIdPrefixForDisplay } from './id-prefix.js';
export {
  groupDependenciesIntoAddOns,
  parseGradleDependencies,
  type RawGradleDependency,
} from './group-add-ons.js';
export {
  buildTableLensMetrics,
  DEFAULT_TABLE_LENS_THRESHOLDS,
  type BuildTableLensMetricsOptions,
  type TableLensAnomaly,
  type TableLensAnomalyCode,
  type TableLensEntityRow,
  type TableLensMetrics,
  type TableLensSummary,
  type TableLensThresholds,
  type TableLensViewRow,
} from './table-lens.js';
export {
  searchBusinessTerms,
  type SearchBusinessTermsOptions,
  type ThingFinderFacets,
  type ThingFinderHit,
  type ThingFinderKind,
  type ThingFinderMatchedIn,
  type ThingFinderSearchResult,
} from './thing-finder.js';
export {
  buildPathIgnoreFn,
  countSourceLines,
  readSourceText,
  resolvePathUnderProjectRoot,
  type PathIgnoreFn,
} from './metrics-paths.js';