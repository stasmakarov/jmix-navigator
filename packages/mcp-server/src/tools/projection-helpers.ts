import {
  buildProjectIndexes,
  resolveEntityContextTarget,
  type EntitySemanticDelta,
  type ProjectScanResult,
  type SemanticDiffResult,
  type TableLensEntityRow,
  type TableLensMetrics,
  type TableLensViewRow,
  type UiNavigationMap,
} from '@jmix-navigator/core';

const TABLE_LENS_ENTITY_SORT_KEYS = [
  'name',
  'module',
  'attributeCount',
  'relationCount',
  'viewCount',
  'roleCount',
  'changesetCount',
  'findingCount',
  'loc',
] as const;

const TABLE_LENS_VIEW_SORT_KEYS = [
  'viewId',
  'module',
  'dataContainerCount',
  'actionCount',
  'roleCount',
  'findingCount',
  'loc',
] as const;

export type TableLensKind = 'entity' | 'view';
export type TableLensSortBy =
  | (typeof TABLE_LENS_ENTITY_SORT_KEYS)[number]
  | (typeof TABLE_LENS_VIEW_SORT_KEYS)[number];

export function filterUiNavigationMapByViewId(
  map: UiNavigationMap,
  viewId: string,
): UiNavigationMap {
  const trimmed = viewId.trim();
  const related = new Set<string>([trimmed]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const edge of map.edges) {
      if (edge.fromViewId && related.has(edge.fromViewId) && edge.toViewId && !related.has(edge.toViewId)) {
        related.add(edge.toViewId);
        grew = true;
      }
      if (edge.toViewId && related.has(edge.toViewId) && edge.fromViewId && !related.has(edge.fromViewId)) {
        related.add(edge.fromViewId);
        grew = true;
      }
    }
  }
  return {
    ...map,
    edges: map.edges.filter(
      (e) =>
        related.has(e.fromViewId) || (e.toViewId !== undefined && related.has(e.toViewId)),
    ),
    unreachableViewCandidates: map.unreachableViewCandidates.filter((c) =>
      related.has(c.viewId),
    ),
  };
}

export function collectErEntityIds(
  model: ProjectScanResult,
  centerEntityId: string,
  depth: number,
  interModuleOnly: boolean,
): string[] {
  const indexes = buildProjectIndexes(model);
  const center = indexes.entityById.get(centerEntityId);
  if (!center) {
    return [centerEntityId];
  }
  const ids = new Set<string>([centerEntityId]);
  const neighborIds = (entityId: string): string[] => {
    const entity = indexes.entityById.get(entityId);
    if (!entity) {
      return [];
    }
    const neighbors: string[] = [];
    for (const rel of indexes.relationsByEntityId.get(entityId) ?? []) {
      const targetId = rel.targetEntityFqn
        ? indexes.entityByFqn.get(rel.targetEntityFqn)?.id
        : undefined;
      if (targetId) {
        neighbors.push(targetId);
      }
    }
    for (const rel of indexes.incomingRelationsByEntityId.get(entityId) ?? []) {
      if (rel.entityId !== entityId) {
        neighbors.push(rel.entityId);
      }
    }
    if (!interModuleOnly) {
      return neighbors;
    }
    return neighbors.filter((otherId) => {
      const other = indexes.entityById.get(otherId);
      return other !== undefined && other.moduleId !== entity.moduleId;
    });
  };

  let frontier = [centerEntityId];
  for (let hop = 0; hop < depth; hop++) {
    const next: string[] = [];
    for (const entityId of frontier) {
      for (const otherId of neighborIds(entityId)) {
        if (ids.has(otherId)) {
          continue;
        }
        ids.add(otherId);
        next.push(otherId);
      }
    }
    frontier = next;
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}

export function shapeTableLensMetrics(
  metrics: TableLensMetrics,
  input: {
    kind?: TableLensKind;
    sortBy?: string;
    limit?: number;
  },
): { metrics: TableLensMetrics; truncated: boolean } {
  const limit = input.limit;
  const kind = input.kind;
  let truncated = false;

  const sortEntities = (rows: TableLensEntityRow[]): TableLensEntityRow[] => {
    const key = input.sortBy;
    if (!key || !(TABLE_LENS_ENTITY_SORT_KEYS as readonly string[]).includes(key)) {
      return rows;
    }
    const field = key as (typeof TABLE_LENS_ENTITY_SORT_KEYS)[number];
    return [...rows].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      if (typeof av === 'number' && typeof bv === 'number') {
        return bv - av || a.name.localeCompare(b.name);
      }
      return String(av).localeCompare(String(bv));
    });
  };

  const sortViews = (rows: TableLensViewRow[]): TableLensViewRow[] => {
    const key = input.sortBy;
    if (!key || !(TABLE_LENS_VIEW_SORT_KEYS as readonly string[]).includes(key)) {
      return rows;
    }
    const field = key as (typeof TABLE_LENS_VIEW_SORT_KEYS)[number];
    return [...rows].sort((a, b) => {
      const av = a[field];
      const bv = b[field];
      if (typeof av === 'number' && typeof bv === 'number') {
        return bv - av || a.viewId.localeCompare(b.viewId);
      }
      return String(av ?? '').localeCompare(String(bv ?? ''));
    });
  };

  let entities = sortEntities(metrics.entities);
  let views = sortViews(metrics.views);

  if (kind === 'entity') {
    views = [];
  } else if (kind === 'view') {
    entities = [];
  }

  const totalRows = entities.length + views.length;
  if (limit !== undefined && limit >= 1 && totalRows > limit) {
    truncated = true;
    if (kind === 'entity') {
      entities = entities.slice(0, limit);
    } else if (kind === 'view') {
      views = views.slice(0, limit);
    } else {
      const entityBudget = Math.min(entities.length, Math.ceil(limit / 2));
      const viewBudget = limit - entityBudget;
      entities = entities.slice(0, entityBudget);
      views = views.slice(0, viewBudget);
    }
  }

  return {
    metrics: { ...metrics, entities, views },
    truncated,
  };
}

export function serializeSemanticDiffForJson(diff: SemanticDiffResult): Record<string, unknown> {
  const entityDeltas: Record<string, EntitySemanticDelta> = {};
  for (const [id, delta] of diff.entities.deltas.entries()) {
    entityDeltas[id] = delta;
  }
  const { deltas: _deltas, ...entitiesRest } = diff.entities;
  return {
    ...diff,
    entities: { ...entitiesRest, deltas: entityDeltas },
  };
}

export function resolveEntityTargetOrThrow(
  model: ProjectScanResult,
  target: string,
):
  | { ok: true; entityId: string }
  | { ok: false; kind: 'not_found' | 'ambiguous'; entityIds?: string[] } {
  const resolved = resolveEntityContextTarget(model, target);
  if (resolved.status === 'not_found') {
    return { ok: false, kind: 'not_found' };
  }
  if (resolved.status === 'ambiguous') {
    return {
      ok: false,
      kind: 'ambiguous',
      entityIds: resolved.matches.map((m) => m.nodeId),
    };
  }
  return { ok: true, entityId: resolved.entityId };
}