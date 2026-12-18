import type { UnresolvedReference } from '../model/issues.js';
import type { ProjectScanResult } from '../model/index.js';

/** Entity node ids when an unresolved reference message indicates ambiguity. */
export function candidateNodeIdsForUnresolved(
  scan: ProjectScanResult,
  ref: UnresolvedReference,
): string[] {
  if (!ref.symbol?.trim() || !ref.message.includes('candidates')) {
    return [];
  }
  const symbol = ref.symbol.trim();
  const matches = scan.entities.filter(
    (e) =>
      e.entityName === symbol ||
      e.fqn === symbol ||
      e.fqn.endsWith(`.${symbol}`),
  );
  return [...new Set(matches.map((e) => e.id))].sort();
}