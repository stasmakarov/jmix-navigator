export { analyzeModuleMap } from './analyze-module-map.js';
export {
  collectBuildMetadata,
  gradleDependsOnEdgesFromMetadata,
  parseModuleBuildFile,
  resolveProjectDependencyTarget,
} from './build-metadata.js';
export { extractModuleEdges } from './extract-edges.js';
export {
  buildOverridesViewEdges,
  collectExternalAddons,
  computeAppClosures,
  computeModuleCouplings,
  detectBoundaryFindings,
  detectConflicts,
  extractMenuToViewEdges,
  mergeEdges,
} from './analyze-modules.js';
export { dedupeEvidence } from './module-evidence.js';
export { renderModuleMapMermaid, type RenderModuleMapMermaidInput } from './render-mermaid.js';
export type {
  AnalyzeModuleMapOptions,
  BuildMapEntry,
  ExternalAddonRef,
  ModuleConflict,
  ModuleCoupling,
  ModuleEdgeKind,
  ModuleEvidence,
  ModuleFinding,
  ModuleFindingKind,
  ModuleMapEdge,
  ModuleMapModule,
  ModuleMapResult,
  ModuleRole,
  ModuleSizes,
  RenderModuleMapMermaidOptions,
} from './types.js';