import { createHash } from 'node:crypto';

import { normalizeScanResult } from './normalize-scan-result.js';
import type { ProjectScanResult } from './project.js';

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
  const entries = keys.map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`);
  return `{${entries.join(',')}}`;
}

/**
 * Deterministic fingerprint of scan model content. Excludes absolute workspace root
 * and other scan-local metadata so identical project trees hash the same.
 */
export function computeModelRevision(scan: ProjectScanResult): string {
  const normalized = normalizeScanResult(scan);
  const { workspaceRoot: _workspaceRoot, ...content } = normalized;
  const payload = stableSerialize(content);
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}