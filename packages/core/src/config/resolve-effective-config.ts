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

function isProfileSpecificDocument(doc: ParsedConfigDocument): boolean {
  return Boolean(doc.filenameProfile || doc.onProfile);
}

export function buildProfileMeta(baseDocuments: ParsedConfigDocument[]): ProfileMeta {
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

function locationRank(location: string): number {
  // `src/main/resources/config` overrides `src/main/resources`.
  return /(^|\/)config$/.test(location.replace(/\\/g, '/')) ? 1 : 0;
}


/** Within one location and specificity: YAML is loaded before .properties, so .properties wins. */
function compareWithinLocation(a: ParsedConfigDocument, b: ParsedConfigDocument): number {
  const fa = a.format === 'yaml' ? 0 : 1;
  const fb = b.format === 'yaml' ? 0 : 1;
  if (fa !== fb) {
    return fa - fb;
  }
  const uri = a.uri.localeCompare(b.uri);
  if (uri !== 0) {
    return uri;
  }
  return a.ordinal - b.ordinal;
}

function profileIndex(expanded: readonly string[], name: string): number {
  return expanded.indexOf(name);
}

/**
 * Spring Boot precedence, lowest first (later entries override earlier ones):
 * for each location (classpath root, then classpath config/):
 *   non-profile documents (yaml before properties, later documents of a file later),
 *   then profile-specific documents in active-profile order (last profile wins).
 * Profile-specific documents activated by `on-profile` follow the filename-specific
 * documents of the same location.
 */
export function orderDocumentsByPrecedence(
  documents: ParsedConfigDocument[],
  expanded: readonly string[],
  applies: (doc: ParsedConfigDocument) => boolean,
): ParsedConfigDocument[] {
  const locations = [...new Set(documents.map((d) => d.location))].sort(
    (a, b) => locationRank(a) - locationRank(b) || a.localeCompare(b),
  );
  const out: ParsedConfigDocument[] = [];
  for (const location of locations) {
    const inLoc = documents.filter((d) => d.location === location);
    const base = inLoc.filter((d) => !isProfileSpecificDocument(d) && !d.filenameProfile);
    out.push(...base.sort(compareWithinLocation));

    const specific: { doc: ParsedConfigDocument; rank: number }[] = [];
    for (const doc of inLoc) {
      if (doc.filenameProfile && profileIndex(expanded, doc.filenameProfile) >= 0) {
        specific.push({ doc, rank: profileIndex(expanded, doc.filenameProfile) });
      }
    }
    for (const doc of inLoc) {
      if (!doc.filenameProfile && doc.onProfile && applies(doc)) {
        specific.push({ doc, rank: expanded.length });
      }
    }
    specific.sort((a, b) => a.rank - b.rank || compareWithinLocation(a.doc, b.doc));
    out.push(...specific.map((s) => s.doc));
  }
  return out;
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

  // Profile declarations come from every document; precedence order is computed
  // after the active profile list is known.
  const orderedDocs = [...module.documents];
  // Lowest precedence first, so the last declaration of active/default is the winner.
  const meta = buildProfileMeta(
    orderDocumentsByPrecedence(orderedDocs, [], () => false).filter((d) => !d.ignored),
  );

  let orderedProfiles: string[] = [];
  if (options.profiles !== undefined) {
    orderedProfiles = [...options.profiles];
  } else if (options.profile) {
    orderedProfiles = [options.profile];
  } else if (meta.activeDeclarations.length > 0) {
    // Not a list merge: the highest-precedence declaration wins.
    orderedProfiles = [...meta.activeDeclarations[meta.activeDeclarations.length - 1]!];
  } else if (meta.defaults.length > 0) {
    orderedProfiles = [...meta.defaults];
  } else {
    orderedProfiles = ['default'];
  }
  // `spring.profiles.default=none` disables the default profile.
  if (orderedProfiles.length === 1 && orderedProfiles[0] === 'none' && !(options.profiles?.length || options.profile)) {
    orderedProfiles = [];
  }

  // `spring.profiles.include` adds profiles before the active ones.
  // Explicit `profiles: []` means the base layer only: no includes either.
  const baseLayerOnly = options.profiles !== undefined && options.profiles.length === 0;
  const included = baseLayerOnly ? [] : meta.includes.flat();
  const selectionWithIncludes = [...included, ...orderedProfiles].filter(
    (p, i, arr) => arr.indexOf(p) === i,
  );

  const knownNames = new Set(module.profiles.map((p) => p.name));
  for (const g of meta.groups.keys()) {
    knownNames.add(g);
  }
  for (const p of orderedProfiles) {
    knownNames.add(p);
  }

  const { expanded, cycles, unknownGroupMembers } = expandProfilesOrdered(
    selectionWithIncludes,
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

  type WinnerEntry = {
    raw: string;
    chain: ConfigPropertyProvenance[];
    excluded: boolean;
    excludedKeys?: never;
  };
  const winners = new Map<string, WinnerEntry>();
  const unresolvedPlaceholders: EffectiveConfigResult['unresolvedPlaceholders'] = [];

  const appliesIgnoringCursorIgnore = (doc: ParsedConfigDocument): boolean => {
    if (doc.onCloudPlatform) {
      // Cloud platform is a runtime condition: unknown in a static preview.
      return false;
    }
    if (doc.onProfile) {
      return evaluateProfileExpression(doc.onProfile, expandedSet) === 'true';
    }
    return true;
  };

  for (const doc of orderedDocs) {
    if (doc.onCloudPlatform && !doc.ignored) {
      unknownSources.push(
        `on-cloud-platform=${doc.onCloudPlatform} in ${doc.uri}#${doc.ordinal} (runtime condition, not applied)`,
      );
    }
  }

  const precedence = orderDocumentsByPrecedence(orderedDocs, expanded, appliesIgnoringCursorIgnore);
  for (const doc of precedence) {
    if (doc.onCloudPlatform) {
      continue;
    }
    for (const prop of doc.properties) {
      if (IMPORT_KEYS.has(prop.key) || prop.key.startsWith('spring.config.import')) {
        if (!doc.ignored) {
          unknownSources.push(`spring.config.import in ${prop.source.file}:${prop.source.line}`);
        }
      }
      const prov = provenanceFromProp(
        prop.source.file,
        prop.source.line,
        prop.documentOrdinal,
        prop.sourceProfile ?? doc.filenameProfile,
      );
      const prev = winners.get(prop.key);
      if (doc.ignored) {
        // Excluded source: remember that it defines the key, never keep its value.
        const chain = prev ? [...prev.chain] : [];
        winners.set(prop.key, { raw: '', chain, excluded: true });
        continue;
      }
      const chain = prev ? [...prev.chain, prov] : [prov];
      winners.set(prop.key, { raw: prop.rawValue, chain, excluded: false });
      for (const ph of prop.placeholderRefs) {
        unresolvedPlaceholders.push({
          key: prop.key,
          placeholder: ph,
          file: prop.source.file,
          line: prop.source.line,
        });
      }
    }
  }

  const keyPrefix = options.keyPrefix?.trim();
  const properties: EffectiveConfigProperty[] = [];
  for (const [key, entry] of [...winners.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (keyPrefix && !key.startsWith(keyPrefix)) {
      continue;
    }
    if (entry.excluded) {
      // The winning source is excluded by .cursorignore: report unknown rather
      // than substituting a lower-precedence value.
      properties.push({
        key,
        display: { state: 'unknown', reason: 'winning source excluded by .cursorignore' },
        winner: null,
        overrideChain: [],
        sensitivity: 'unknown',
      });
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