import type { SchemaVersion } from '../model/index.js';

export type ModuleRole = 'core' | 'flowui' | 'integration' | 'starter' | 'app' | 'unknown';

export interface ModuleEvidence {
  file: string;
  line: number;
  detail: string;
}

export type ModuleEdgeKind =
  | 'gradleDependsOn'
  | 'jmixDependsOn'
  | 'replacesEntity'
  | 'extends'
  | 'overridesView'
  | 'implements'
  | 'listensTo'
  | 'menuToView';

export interface BuildMapEntry {
  id: string;
  /** Workspace-relative POSIX directory of this Gradle build root (`'.'` = composite root). */
  dir: string;
  group?: string;
  version?: string;
  bomVersion?: string;
  jmixPluginVersion?: string;
  /** Primary `build.gradle` / `.kts` for this build (workspace-relative POSIX). */
  buildFile?: string;
  /** 1-based line of `bomVersion` in {@link buildFile} when present. */
  bomVersionLine?: number;
  /** 1-based line of Jmix plugin version in {@link buildFile} when present. */
  jmixPluginVersionLine?: number;
  subprojects: string[];
}

export interface ModuleSizes {
  entities: number;
  views: number;
  services: number;
  liquibase: number;
}

export interface ModuleMapModule {
  id: string;
  buildId: string;
  name: string;
  projectPath: string;
  directory: string;
  group?: string;
  archivesName?: string;
  role: ModuleRole;
  sizes: ModuleSizes;
}

export interface ModuleMapEdge {
  from: string;
  to: string;
  kind: ModuleEdgeKind;
  evidence: ModuleEvidence[];
}

export interface ModuleCoupling {
  from: string;
  to: string;
  countsByKind: Partial<Record<ModuleEdgeKind, number>>;
  totalCount: number;
  evidence: ModuleEvidence[];
}

export type ModuleConflictSymbolKind = 'viewId' | 'route' | 'menuId' | 'entityName';

export interface ModuleConflictCandidate {
  moduleId: string;
  targetId?: string;
  evidence: ModuleEvidence[];
}

export interface ModuleConflict {
  appModuleId: string;
  kind: ModuleConflictSymbolKind;
  symbol: string;
  state: 'ambiguous';
  candidates: ModuleConflictCandidate[];
}

export type ModuleFindingKind =
  | 'core-imports-flowui'
  | 'mismatched-bom-version'
  | 'mismatched-jmix-plugin-version';

export interface ModuleFinding {
  kind: ModuleFindingKind;
  message: string;
  evidence: ModuleEvidence[];
  /** Related module or build ids when applicable. */
  relatedIds?: string[];
}

export interface ExternalAddonRef {
  coordinate: string;
  group: string;
  artifact: string;
  evidence: ModuleEvidence[];
}

export interface ModuleMapResult {
  schemaVersion: SchemaVersion;
  builds: BuildMapEntry[];
  modules: ModuleMapModule[];
  edges: ModuleMapEdge[];
  couplings: ModuleCoupling[];
  /** App module id → sorted list of module ids in its Gradle dependency closure (inclusive). */
  appClosures: Record<string, string[]>;
  conflicts: ModuleConflict[];
  findings: ModuleFinding[];
  externalAddons: ExternalAddonRef[];
}

export interface AnalyzeModuleMapOptions {
  /** When true (default), paths matching workspace `.cursorignore` are omitted from all evidence and scan-derived edges/conflicts. */
  respectCursorIgnore?: boolean;
}

export interface RenderModuleMapMermaidOptions {
  /** Omit starter-role modules as standalone nodes (edges still counted in couplings). */
  collapseStarters?: boolean;
}