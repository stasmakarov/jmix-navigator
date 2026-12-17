export { SCHEMA_VERSION, type SchemaVersion } from './schema.js';
export type { Provenance, ProvenanceConfidence } from './provenance.js';
export {
  attributeNodeId,
  entityNodeId,
  enumNodeId,
  gradleProjectPathToModuleName,
  moduleNodeId,
  viewNodeId,
} from './ids.js';
export type {
  AttributeFact,
  EntityInstanceName,
  EntityFact,
  EnumFact,
  EnumValueFact,
  JmixDependencyFact,
  ProjectPropertiesFact,
  ProjectPropertyValue,
  ProjectRepositoryFact,
  RelationFact,
  RelationKind,
  ViewDataContainerFact,
  ViewDataContainerKind,
  ViewFact,
} from './facts.js';
export type {
  ScanConflict,
  ScanConflictKind,
  ScanGap,
  ScanGapKind,
  ScanUnresolvedKind,
  UnresolvedReference,
} from './issues.js';
export type {
  DiscoveredFiles,
  GradleModuleInfo,
  JmixProjectInfo,
  ProjectFacts,
  ProjectScanResult,
} from './project.js';