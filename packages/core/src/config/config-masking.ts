import type { ConfigDisplayValue, ConfigMaskMode } from './types.js';

const SENSITIVE_KEY_RE = /password|secret|token|key/i;

export const DEFAULT_SENSITIVE_PROFILES = ['prod', 'staging'];
export const DEFAULT_MASK_MODE: ConfigMaskMode = 'sensitiveProfiles';

export function isSensitiveConfigKey(key: string): boolean {
  return SENSITIVE_KEY_RE.test(key);
}

/** Profile from filename: `application-prod.properties` → `prod`. */
export function filenameProfileFromPath(filePath: string): string | undefined {
  const base = filePath.split('/').pop() ?? filePath;
  const m = base.match(/^application-(?<profile>[a-zA-Z0-9._-]+)\.(properties|ya?ml)$/i);
  return m?.groups?.profile;
}

export function shouldMaskConfigValue(params: {
  key: string;
  sourceFile: string;
  sourceProfile?: string;
  maskEnabled: boolean;
  maskMode: ConfigMaskMode;
  sensitiveProfiles: readonly string[];
}): boolean {
  if (!params.maskEnabled || params.maskMode === 'off') {
    return false;
  }
  if (!isSensitiveConfigKey(params.key)) {
    return false;
  }
  // Policy is filename-based: `on-profile` in a base multi-document file does not
  // turn it into `application-<profile>.*` (DESIGN §9.6).
  const effectiveProfile = filenameProfileFromPath(params.sourceFile);

  if (params.maskMode === 'all') {
    return true;
  }

  if (!effectiveProfile) {
    return false;
  }

  const normalized = effectiveProfile.toLowerCase();
  return params.sensitiveProfiles.some((p) => p.toLowerCase() === normalized);
}

export function displayConfigValue(
  rawValue: string,
  masked: boolean,
  hasPlaceholders: boolean,
): ConfigDisplayValue {
  if (masked) {
    return { state: 'masked', reason: 'sensitiveProfiles policy' };
  }
  if (hasPlaceholders) {
    return { state: 'reference', text: rawValue };
  }
  return { state: 'visible', text: rawValue };
}