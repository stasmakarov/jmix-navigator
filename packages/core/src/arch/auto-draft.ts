import yaml from 'js-yaml';

import type { ModuleMapModule, ModuleMapResult } from '../modules/types.js';
import type { ProjectScanResult } from '../model/index.js';
import { sluggifyArchModuleId } from './auto-draft-ids.js';
import { parseArchConfigYaml } from './parse-arch-config.js';
import { TECHNICAL_PACKAGE_SEGMENTS } from './technical-packages.js';
import type {
  ArchConfig,
  ArchContextEntry,
  ArchModuleEntry,
  ArchModuleLayer,
  GenerateArchConfigDraftInput,
  InferredArchConfigDraft,
} from './types.js';
import { ARCH_CONFIG_SCHEMA_VERSION } from './types.js';

function layerFromRole(role: ModuleMapModule['role']): ArchModuleLayer {
  switch (role) {
    case 'core':
      return 'core';
    case 'flowui':
      return 'flowui';
    case 'integration':
      return 'integration';
    case 'starter':
      return 'starter';
    case 'app':
      return 'app';
    default:
      return 'unknown';
  }
}

function collectPackages(model: ProjectScanResult): string[] {
  const set = new Set<string>();
  for (const e of model.entities) {
    set.add(e.package);
  }
  for (const b of model.beans) {
    set.add(b.packageName);
  }
  for (const v of model.views) {
    if (v.controllerFqn) {
      set.add(v.controllerFqn.split('.').slice(0, -1).join('.'));
    }
  }
  return [...set];
}

function longestCommonPrefixSegments(packages: string[]): string[] {
  if (packages.length === 0) {
    return [];
  }
  const split = packages.map((p) => p.split('.'));
  const first = split[0]!;
  const prefix: string[] = [];
  for (let i = 0; i < first.length; i++) {
    const seg = first[i]!;
    if (split.every((parts) => parts[i] === seg)) {
      prefix.push(seg);
    } else {
      break;
    }
  }
  return prefix;
}

function candidateContextKey(packageName: string, baseSegments: string[]): string | undefined {
  const parts = packageName.split('.');
  const rest = parts.slice(baseSegments.length);
  while (rest.length > 0 && TECHNICAL_PACKAGE_SEGMENTS.has(rest[rest.length - 1]!)) {
    rest.pop();
  }
  for (const seg of rest) {
    if (!TECHNICAL_PACKAGE_SEGMENTS.has(seg)) {
      return seg;
    }
  }
  return undefined;
}

function buildInferredModules(moduleMap: ModuleMapResult): Record<string, ArchModuleEntry> {
  const modules: Record<string, ArchModuleEntry> = {};
  const usedIds = new Set<string>();

  for (const mod of moduleMap.modules) {
    let id = sluggifyArchModuleId(mod.name || mod.projectPath.replace(/:/g, '-'));
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${sluggifyArchModuleId(mod.name)}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    modules[id] = {
      root: mod.directory.replace(/\\/g, '/').replace(/^\.\//, '') || '.',
      layer: layerFromRole(mod.role),
    };
  }
  return modules;
}

function archModuleForGradle(
  gradleModuleId: string,
  moduleMap: ModuleMapResult,
  archModules: Record<string, ArchModuleEntry>,
): string | undefined {
  const gradle = moduleMap.modules.find((m) => m.id === gradleModuleId);
  if (!gradle) {
    return undefined;
  }
  const dir = gradle.directory.replace(/\\/g, '/').replace(/^\.\//, '');
  for (const [id, entry] of Object.entries(archModules)) {
    if (entry.root === dir || (entry.root === '.' && dir === '.')) {
      return id;
    }
  }
  return undefined;
}

export function generateArchConfigDraft(
  input: GenerateArchConfigDraftInput,
): InferredArchConfigDraft {
  const { moduleMap, model } = input;
  const notes: string[] = [
    'Inferred draft — review module layers, contexts, and package globs before committing.',
  ];

  const modules = buildInferredModules(moduleMap);
  const packages = collectPackages(model);
  const baseSegments = longestCommonPrefixSegments(packages);

  const contextPackages = new Map<string, Set<string>>();
  const contextModules = new Map<string, Set<string>>();

  for (const pkg of packages) {
    const key = candidateContextKey(pkg, baseSegments);
    if (!key || TECHNICAL_PACKAGE_SEGMENTS.has(key)) {
      continue;
    }
    const set = contextPackages.get(key) ?? new Set<string>();
    set.add(pkg);
    contextPackages.set(key, set);
  }

  for (const entity of model.entities) {
    const key = candidateContextKey(entity.package, baseSegments);
    if (!key || TECHNICAL_PACKAGE_SEGMENTS.has(key)) {
      continue;
    }
    const archMod = archModuleForGradle(entity.moduleId, moduleMap, modules);
    if (archMod) {
      const mods = contextModules.get(key) ?? new Set<string>();
      mods.add(archMod);
      contextModules.set(key, mods);
    }
  }

  const contexts: Record<string, ArchContextEntry> = {};
  for (const [contextId, pkgs] of contextPackages) {
    const globs = new Set<string>();
    for (const pkg of pkgs) {
      globs.add(`${pkg}.**`);
    }
    contexts[contextId] = {
      modules: contextModules.has(contextId)
        ? [...contextModules.get(contextId)!].sort()
        : undefined,
      packages: [...globs].sort(),
    };
  }

  for (const seg of TECHNICAL_PACKAGE_SEGMENTS) {
    if (contexts[seg]) {
      notes.push(`Removed inferred context "${seg}" (technical package segment).`);
      delete contexts[seg];
    }
  }

  const config: ArchConfig = {
    schemaVersion: ARCH_CONFIG_SCHEMA_VERSION,
    modules,
    contexts,
    rules: {},
  };

  const yamlText = yaml.dump(config, { lineWidth: 120, noRefs: true, sortKeys: false });

  const roundTrip = parseArchConfigYaml(yamlText, {
    workspaceRoot: input.workspaceRoot,
    moduleMap,
  });
  if (roundTrip.config) {
    notes.push('YAML round-trip parsed successfully.');
  } else {
    notes.push('Warning: inferred YAML did not round-trip through the parser.');
  }

  return {
    inferred: true,
    config,
    yaml: yamlText,
    notes,
  };
}