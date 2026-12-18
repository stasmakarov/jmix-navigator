import type { Provenance } from '../model/provenance.js';

export type ConfigFormat = 'properties' | 'yaml';

export type ConfigMaskMode = 'off' | 'sensitiveProfiles' | 'all';

export interface ConfigSourceRange {
  file: string;
  line: number;
  endLine?: number;
}

export interface ParsedConfigProperty {
  key: string;
  rawValue: string;
  source: ConfigSourceRange;
  /** Profile from filename (`application-dev.properties`) or document `on-profile`, not active selection. */
  sourceProfile?: string;
  documentOrdinal: number;
  duplicateOfKey?: boolean;
  placeholderRefs: string[];
}

export interface ParsedConfigDocument {
  uri: string;
  ordinal: number;
  format: ConfigFormat;
  location: string;
  filenameProfile?: string;
  onProfile?: string;
  onCloudPlatform?: string;
  /** When true, file or document is excluded from reads (`.cursorignore`). */
  ignored: boolean;
  properties: ParsedConfigProperty[];
  issues: string[];
}

export interface ProfileDeclaration {
  moduleId: string;
  name: string;
  declarations: ConfigSourceRange[];
}

export interface ProfileSpringBean {
  fqn: string;
  methodName?: string;
  moduleId: string;
  profileExpressions: string[];
  registration: 'component' | 'beanMethod' | 'configuration';
  provenance: Provenance;
  expressionState: 'known' | 'partial' | 'unknown';
}

export interface SpringConfigModuleIndex {
  moduleId: string;
  moduleName: string;
  documents: ParsedConfigDocument[];
  profiles: ProfileDeclaration[];
  beans: ProfileSpringBean[];
}

export interface SpringConfigIndex {
  modules: SpringConfigModuleIndex[];
}

export interface ConfigPropertyProvenance {
  file: string;
  line: number;
  documentOrdinal: number;
  sourceProfile?: string;
}

export interface ConfigDisplayValue {
  state: 'visible' | 'reference' | 'masked' | 'unknown';
  text?: string;
  reason?: string;
}

export interface EffectiveConfigProperty {
  key: string;
  display: ConfigDisplayValue;
  winner: ConfigPropertyProvenance | null;
  overrideChain: ConfigPropertyProvenance[];
  sensitivity: 'public' | 'secret' | 'unknown';
}

export interface EffectiveConfigBeanSummary {
  fqn: string;
  methodName?: string;
  moduleId: string;
  profileExpressions: string[];
  match: 'active' | 'inactive' | 'unknown' | 'partial';
  registration: ProfileSpringBean['registration'];
  provenance: Provenance;
}

export interface ResolveEffectiveConfigOptions {
  workspaceRoot: string;
  moduleId?: string;
  moduleName?: string;
  profiles?: string[];
  profile?: string;
  keyPrefix?: string;
  maskSecrets?: boolean;
  maskMode?: ConfigMaskMode;
  sensitiveProfiles?: string[];
}

export interface EffectiveConfigResult {
  mode: 'staticPreview';
  partial: boolean;
  moduleId: string;
  moduleName: string;
  orderedProfiles: string[];
  expandedProfiles: string[];
  properties: EffectiveConfigProperty[];
  unresolvedPlaceholders: { key: string; placeholder: string; file: string; line: number }[];
  unknownSources: string[];
  activeBeans: EffectiveConfigBeanSummary[];
  inactiveBeans: EffectiveConfigBeanSummary[];
  maskingPolicy: { mode: ConfigMaskMode; sensitiveProfiles: string[] };
}

export class EffectiveConfigError extends Error {
  constructor(
    message: string,
    readonly code: 'ambiguous_module' | 'module_required' | 'unknown_module',
  ) {
    super(message);
    this.name = 'EffectiveConfigError';
  }
}