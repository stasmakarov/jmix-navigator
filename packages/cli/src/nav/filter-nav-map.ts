import type { UiNavigationMap } from '@jmix-navigator/core';

/** Narrow navigation map to edges touching a view id (from, to, or substring match). */
export function filterUiNavigationMap(map: UiNavigationMap, viewId: string): UiNavigationMap {
  const needle = viewId.toLowerCase();
  const edges = map.edges.filter((edge) => {
    const from = edge.fromViewId.toLowerCase();
    const to = (edge.toViewId ?? '').toLowerCase();
    return from.includes(needle) || to.includes(needle);
  });
  const reachableIds = new Set<string>();
  for (const edge of edges) {
    reachableIds.add(edge.fromViewId);
    if (edge.toViewId) {
      reachableIds.add(edge.toViewId);
    }
  }
  const unreachableViewCandidates = map.unreachableViewCandidates.filter((c) =>
    reachableIds.has(c.viewId),
  );
  return {
    schemaVersion: map.schemaVersion,
    edges,
    unreachableViewCandidates,
  };
}