import type { EntitySemanticDelta, SemanticDiffResult } from '@jmix-navigator/core';

function sortedMapRecord<V>(map: Map<string, V>): Record<string, V> {
  const out: Record<string, V> = {};
  for (const key of [...map.keys()].sort((a, b) => a.localeCompare(b))) {
    out[key] = map.get(key)!;
  }
  return out;
}

type EntityDiffJson = Omit<SemanticDiffResult['entities'], 'deltas'> & {
  deltas: Record<string, EntitySemanticDelta>;
};

/** JSON-safe semantic diff (Map fields become sorted plain objects). */
export type SemanticDiffJson = Omit<SemanticDiffResult, 'entities'> & {
  entities: EntityDiffJson;
};

export function semanticDiffForJson(diff: SemanticDiffResult): SemanticDiffJson {
  const { entities, ...rest } = diff;
  return {
    ...rest,
    entities: {
      added: entities.added,
      removed: entities.removed,
      modified: entities.modified,
      deltas: sortedMapRecord(entities.deltas),
    },
  };
}