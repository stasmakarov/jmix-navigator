import type { ProjectScanResult } from '../model/index.js';
import { isPathIgnored, loadCursorIgnoreRules } from '../context/cursorignore.js';
import { buildSpringConfigIndex } from './build-config-index.js';
import {
  DEFAULT_MASK_MODE,
  DEFAULT_SENSITIVE_PROFILES,
  displayConfigValue,
  shouldMaskConfigValue,
} from './config-masking.js';
import { collectProfileListValue, expandProfilesOrdered, type ProfileMeta } from './expand-profiles.js';
import { beanMatchesProfiles, evaluateProfileExpression } from './profile-expression.js';
import type {
  ConfigPropertyProvenance,
  EffectiveConfigBeanSummary,
  EffectiveConfigProperty,
  EffectiveConfigResult,
  ParsedConfigDocument,
  ResolveEffectiveConfigOptions,
  SpringConfigModuleIndex,
} from './types.js';
import { EffectiveConfigError } from './types.js';

const IMPORT_KEYS = new Set(['spring.config.import', 'spring.config.additional-location', 'spring.config.location']);

function modulesDeclaringProfile(index: SpringConfigModuleIndex[], profile: string): string[] {
  const hits: string[] = [];
  for (const mod of index) {
    if (mod.profiles.some((p) => p.name === profile)) {
      hits.push(mod.moduleId);
    }
  }
  return hits;
}

function resolveTargetModule(
  index: SpringConfigModuleIndex[],
  options: ResolveEffectiveConfigOptions,
): SpringConfigModuleIndex {
  const byId = new Map(index.map((m) => [m.moduleId, m]));
  const byName = new Map(index.map((m) => [m.moduleName, m]));

  if (options.moduleId) {
    const hit = byId.get(options.moduleId);
    if (!hit) {
      throw new EffectiveConfigError(`Unknown module id: ${options.moduleId}`, 'unknown_module');
    }
    return hit;
  }
  if (options.moduleName) {
    const hit = byName.get(options.moduleName);
    if (!hit) {
      throw new EffectiveConfigError(`Unknown module name: ${options.moduleName}`, 'unknown_module');
    }
    return hit;
  }

  const profileHint = options.profile ?? options.profiles?.[0];
  if (profileHint) {
    const declaring = modulesDeclaringProfile(index, profileHint);
    if (declaring.length > 1) {
      throw new EffectiveConfigError(
        `Profile "${profileHint}" exists in multiple modules; specify module`,
        'ambiguous_module',
      );
    }
    if (declaring.length === 1) {
      return byId.get(declaring[0]!)!;
    }
  }

  const withConfig = index.filter((m) => m.documents.some((d) => !d.ignored && d.properties.length > 0));
  if (withConfig.length === 1) {
    return withConfig[0]!;
  }
  if (withConfig.length === 0 && index.length === 1) {
    return index[0]!;
  }
  throw new EffectiveConfigError(
    'Module is required when multiple Gradle modules expose Spring configuration',
    'module_required',
  );
}

function documentApplies(
  doc: ParsedConfigDocument,
  expandedProfiles: ReadonlySet<string>,
): boolean {
  if (doc.ignored) {
    return false;
  }
  if (doc.onProfile) {
    const state = evaluateProfileExpression(doc.onProfile, expandedProfiles);
    return state === 'true';
  }
  if (doc.filenameProfile) {
    return expandedProfiles.has(doc.filenameProfile);
  }
  return true;
}

function isProfileSpecificDocument(doc: ParsedConfigDocument): boolean {
  return Boolean(doc.filenameProfile || doc.onProfile);
}

function buildProfileMeta(baseDocuments: ParsedConfigDocument[]): ProfileMeta {
  const groups = new Map<string, string[]>();
  const includes: string[][] = [];
  const defaults: string[] = [];
  const activeDeclarations: string[][] = [];

  for (const doc of baseDocuments) {
    if (doc.ignored || isProfileSpecificDocument(doc)) {
      continue;
    }
    for (const prop of doc.properties) {
      if (prop.key.startsWith('spring.profiles.group.')) {
        const groupName = prop.key.slice('spring.profiles.group.'.length);
        groups.set(groupName, collectProfileListValue(prop.rawValue));
      } else if (prop.key === 'spring.profiles.include' || /^spring\.profiles\.include\[\d+]/.test(prop.key)) {
        includes.push(collectProfileListValue(prop.rawValue));
      } else if (prop.key === 'spring.profiles.default') {
        defaults.push(...collectProfileListValue(prop.rawValue));
      } else if (prop.key === 'spring.profiles.active' || /^spring\.profiles\.active\[\d+]/.test(prop.key)) {
        activeDeclarations.push(collectProfileListValue(prop.rawValue));
      }
    }
  }

  return { groups, includes, defaults, activeDeclarations };
}

function orderedDocuments(module: SpringConfigModuleIndex): ParsedConfigDocument[] {
  return [...module.documents].sort((a, b) => {
    const loc = a.location.localeCompare(b.location);
    if (loc !== 0) {
      return loc;
    }
    const propsBeforeYaml = a.format === b.format ? 0 : a.format === 'properties' ? -1 : 1;
    if (propsBeforeYaml !== 0) {
      return propsBeforeYaml;
    }
    const uri = a.uri.localeCompare(b.uri);
    if (uri !== 0) {
      return uri;
    }
    return a.ordinal - b.ordinal;
  });
}

function provenanceFromProp(
  file: string,
  line: number,
  documentOrdinal: number,
  sourceProfile?: string,
): ConfigPropertyProvenance {
  return { file, line, documentOrdinal, sourceProfile };
}

export async function resolveEffectiveConfig(
  scan: ProjectScanResult,
  options: ResolveEffectiveConfigOptions,
): Promise<EffectiveConfigResult> {
  const index = await buildSpringConfigIndex(scan);
  const module = resolveTargetModule(index.modules, options);

  const maskMode = options.maskMode ?? DEFAULT_MASK_MODE;
  const maskEnabled = options.maskSecrets !== false;
  const sensitiveProfiles = options.sensitiveProfiles ?? DEFAULT_SENSITIVE_PROFILES;

  const orderedDocs = orderedDocuments(module);
  const meta = buildProfileMeta(orderedDocs);

  let orderedProfiles: string[] = [];
  if (options.profiles && options.profiles.length > 0) {
    orderedProfiles = [...options.profiles];
  } else if (options.profile) {
    orderedProfiles = [options.profile];
  } else if (meta.activeDeclarations.length > 0) {
    orderedProfiles = meta.activeDeclarations.flat();
  } else if (meta.defaults.length > 0) {
    orderedProfiles = [...meta.defaults];
  } else {
    orderedProfiles = ['default'];
  }

  const knownNames = new Set(module.profiles.map((p) => p.name));
  for (const g of meta.groups.keys()) {
    knownNames.add(g);
  }
  for (const p of orderedProfiles) {
    knownNames.add(p);
  }

  const { expanded, cycles, unknownGroupMembers } = expandProfilesOrdered(
    orderedProfiles,
    meta,
    knownNames,
  );

  const expandedSet = new Set(expanded);
  const unknownSources: string[] = [];
  if (cycles.length > 0) {
    unknownSources.push(`profile group cycles: ${cycles.join('; ')}`);
  }
  for (const m of unknownGroupMembers) {
    unknownSources.push(`unknown profile group member: ${m}`);
  }

  unknownSources.push('environment variables');
  unknownSources.push('command-line arguments');
  unknownSources.push('external spring.config.import (unresolved)');

  const cursorRules = loadCursorIgnoreRules(scan.workspaceRoot);
  for (const doc of orderedDocs) {
    if (doc.ignored) {
      unknownSources.push(`cursorignore: ${doc.uri}`);
    }
  }

  const winners = new Map<string, { raw: string; chain: ConfigPropertyProvenance[] }>();
  const unresolvedPlaceholders: EffectiveConfigResult['unresolvedPlaceholders'] = [];

  const applyDoc = (doc: ParsedConfigDocument, layer: 'base' | 'profile') => {
    if (doc.ignored) {
      return;
    }
    for (const prop of doc.properties) {
      if (IMPORT_KEYS.has(prop.key) || prop.key.startsWith('spring.config.import')) {
        unknownSources.push(`spring.config.import in ${prop.source.file}:${prop.source.line}`);
      }
      const prov = provenanceFromProp(
        prop.source.file,
        prop.source.line,
        prop.documentOrdinal,
        prop.sourceProfile ?? doc.filenameProfile,
      );
      const prev = winners.get(prop.key);
      const chain = prev ? [...prev.chain, prov] : [prov];
      winners.set(prop.key, { raw: prop.rawValue, chain });
      for (const ph of prop.placeholderRefs) {
        unresolvedPlaceholders.push({
          key: prop.key,
          placeholder: ph,
          file: prop.source.file,
          line: prop.source.line,
        });
      }
      void layer;
    }
  };

  for (const doc of orderedDocs) {
    if (isProfileSpecificDocument(doc)) {
      continue;
    }
    applyDoc(doc, 'base');
  }

  const appliedOnProfile = new Set<string>();
  for (const profileName of expanded) {
    for (const doc of orderedDocs) {
      if (!doc.filenameProfile || doc.filenameProfile !== profileName) {
        continue;
      }
      applyDoc(doc, 'profile');
    }
  }
  for (const doc of orderedDocs) {
    if (!doc.onProfile) {
      continue;
    }
    const docKey = `${doc.uri}#${doc.ordinal}`;
    if (appliedOnProfile.has(docKey)) {
      continue;
    }
    if (documentApplies(doc, expandedSet)) {
      appliedOnProfile.add(docKey);
      applyDoc(doc, 'profile');
    }
  }

  const keyPrefix = options.keyPrefix?.trim();
  const properties: EffectiveConfigProperty[] = [];
  for (const [key, entry] of [...winners.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (keyPrefix && !key.startsWith(keyPrefix)) {
      continue;
    }
    const winner = entry.chain[entry.chain.length - 1]!;
    const masked = shouldMaskConfigValue({
      key,
      sourceFile: winner.file,
      sourceProfile: winner.sourceProfile,
      maskEnabled,
      maskMode,
      sensitiveProfiles,
    });
    const hasPlaceholders = entry.raw.includes('${');
    if (masked && cursorRules && isPathIgnored(winner.file, cursorRules)) {
      unknownSources.push(`cursorignore winner: ${winner.file}`);
      properties.push({
        key,
        display: { state: 'unknown', reason: 'excluded by .cursorignore' },
        winner: null,
        overrideChain: [],
        sensitivity: 'unknown',
      });
      continue;
    }

    properties.push({
      key,
      display: displayConfigValue(entry.raw, masked, hasPlaceholders),
      winner,
      overrideChain: entry.chain,
      sensitivity: masked ? 'secret' : hasPlaceholders ? 'unknown' : 'public',
    });
  }

  const activeProfiles = expandedSet;
  const activeBeans: EffectiveConfigBeanSummary[] = [];
  const inactiveBeans: EffectiveConfigBeanSummary[] = [];

  for (const bean of module.beans) {
    const match = beanMatchesProfiles(bean.profileExpressions, activeProfiles);
    const row: EffectiveConfigBeanSummary = {
      fqn: bean.fqn,
      methodName: bean.methodName,
      moduleId: bean.moduleId,
      profileExpressions: bean.profileExpressions,
      match,
      registration: bean.registration,
      provenance: bean.provenance,
    };
    if (match === 'active' || match === 'partial') {
      activeBeans.push(row);
    } else {
      inactiveBeans.push(row);
    }
  }

  const partial =
    unknownSources.length > 0 ||
    unresolvedPlaceholders.length > 0 ||
    module.documents.some((d) => d.issues.length > 0);

  return {
    mode: 'staticPreview',
    partial,
    moduleId: module.moduleId,
    moduleName: module.moduleName,
    orderedProfiles,
    expandedProfiles: expanded,
    properties,
    unresolvedPlaceholders,
    unknownSources: [...new Set(unknownSources)],
    activeBeans,
    inactiveBeans,
    maskingPolicy: { mode: maskMode, sensitiveProfiles: [...sensitiveProfiles] },
  };
}