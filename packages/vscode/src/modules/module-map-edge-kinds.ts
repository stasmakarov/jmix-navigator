import type { ModuleEdgeKind } from '@jmix-navigator/core';

/** Stable order for filters and Mermaid label keys. */
export const MODULE_EDGE_KINDS: ModuleEdgeKind[] = [
  'gradleDependsOn',
  'jmixDependsOn',
  'replacesEntity',
  'extends',
  'overridesView',
  'implements',
  'listensTo',
  'menuToView',
];

export function primaryCouplingKind(
  countsByKind: Partial<Record<ModuleEdgeKind, number>>,
): ModuleEdgeKind {
  let best: ModuleEdgeKind = 'gradleDependsOn';
  let bestCount = -1;
  for (const kind of MODULE_EDGE_KINDS) {
    const count = countsByKind[kind] ?? 0;
    if (count > bestCount) {
      bestCount = count;
      best = kind;
    }
  }
  return best;
}