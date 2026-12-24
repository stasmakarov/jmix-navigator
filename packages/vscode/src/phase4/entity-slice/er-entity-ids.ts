import { buildProjectIndexes, type EntitySliceByModule, type ProjectScanResult } from '@jmix-navigator/core';

/** Entity id plus 1-hop relation neighbors for ER Mermaid. */
export function oneHopErEntityIds(
  slice: EntitySliceByModule,
  scan: ProjectScanResult,
): string[] {
  const entityId = slice.entityId;
  const indexes = buildProjectIndexes(scan);
  const ids = new Set<string>([entityId]);

  for (const rel of indexes.relationsByEntityId.get(entityId) ?? []) {
    if (rel.targetEntityFqn) {
      const target = indexes.entityByFqn.get(rel.targetEntityFqn);
      if (target) {
        ids.add(target.id);
      }
    }
  }
  for (const rel of indexes.incomingRelationsByEntityId.get(entityId) ?? []) {
    ids.add(rel.entityId);
  }

  for (const group of slice.groups) {
    for (const item of group.items) {
      if (item.kind === 'entity' && scan.entities.some((e) => e.id === item.id)) {
        ids.add(item.id);
      }
    }
  }

  return [...ids].sort((a, b) => a.localeCompare(b));
}