import type { SpringConfigIndex } from '@jmix-navigator/core';

export const LAUNCH_MODULE_CONFIG = 'jmixNavigator.launch.moduleId';
export const LAUNCH_PROFILES_CONFIG = 'jmixNavigator.launch.profiles';
export const MASK_SECRETS_CONFIG = 'jmixNavigator.maskSecrets';
export const SENSITIVE_PROFILES_CONFIG = 'jmixNavigator.sensitiveProfiles';

export interface LaunchProfileSelection {
  moduleId: string;
  moduleName: string;
  profiles: string[];
}

export interface ProfileCandidate {
  /** Unique id for quick pick: `moduleId:profileName` */
  pickId: string;
  moduleId: string;
  moduleName: string;
  profileName: string;
  label: string;
  description?: string;
}

export function listProfileCandidates(index: SpringConfigIndex | undefined): ProfileCandidate[] {
  if (!index) {
    return [];
  }
  const out: ProfileCandidate[] = [];
  for (const mod of index.modules) {
    const names = new Set<string>();
    for (const p of mod.profiles) {
      names.add(p.name);
    }
    for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
      const qualified =
        mod.profiles.filter((p) => p.name === name).length > 1 ||
        profileNameAmbiguousAcrossModules(index, name);
      const label = qualified ? `${mod.moduleName}:${name}` : name;
      out.push({
        pickId: `${mod.moduleId}:${name}`,
        moduleId: mod.moduleId,
        moduleName: mod.moduleName,
        profileName: name,
        label,
        description: mod.moduleName,
      });
    }
  }
  return out;
}

export function profileNameAmbiguousAcrossModules(
  index: SpringConfigIndex | undefined,
  profileName: string,
): boolean {
  if (!index) {
    return false;
  }
  let count = 0;
  for (const mod of index.modules) {
    if (mod.profiles.some((p) => p.name === profileName)) {
      count += 1;
    }
  }
  return count > 1;
}

export function modulesForProfileName(
  index: SpringConfigIndex | undefined,
  profileName: string,
): { moduleId: string; moduleName: string }[] {
  if (!index) {
    return [];
  }
  return index.modules
    .filter((m) => m.profiles.some((p) => p.name === profileName))
    .map((m) => ({ moduleId: m.moduleId, moduleName: m.moduleName }));
}

export function readMaskingFromConfiguration(
  get: <T>(key: string) => T | undefined,
): {
  maskMode: 'off' | 'sensitiveProfiles' | 'all';
  sensitiveProfiles: string[];
} {
  const maskMode = get<string>(MASK_SECRETS_CONFIG) ?? 'sensitiveProfiles';
  const sensitiveProfiles = get<string[]>(SENSITIVE_PROFILES_CONFIG) ?? ['prod', 'staging'];
  const mode =
    maskMode === 'off' || maskMode === 'all' || maskMode === 'sensitiveProfiles'
      ? maskMode
      : 'sensitiveProfiles';
  return { maskMode: mode, sensitiveProfiles };
}