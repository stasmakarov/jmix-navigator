import type { MenuItemFact, UnresolvedReference, ViewFact } from '../model/index.js';

export interface ResolveMenuResult {
  menuItems: MenuItemFact[];
  unresolved: UnresolvedReference[];
}

export function resolveMenuItems(
  menuItems: MenuItemFact[],
  views: ViewFact[],
): ResolveMenuResult {
  const viewIds = new Set<string>();
  for (const view of views) {
    if (!view.viewId || view.viewId.startsWith('descriptor:')) {
      continue;
    }
    if (view.viewId.startsWith('controller:')) {
      continue;
    }
    viewIds.add(view.viewId);
  }

  const unresolved: UnresolvedReference[] = [];
  const resolvedItems = menuItems.map((item) => {
    if (!item.viewId) {
      return { ...item };
    }
    const viewId = item.viewId.trim();
    if (viewIds.has(viewId)) {
      return { ...item, resolvedViewId: viewId };
    }
    unresolved.push({
      kind: 'broken-reference',
      message: `Menu item references unknown view id: ${viewId}`,
      symbol: viewId,
      fromPath: item.provenance.file,
      provenance: item.provenance,
    });
    return { ...item };
  });

  return { menuItems: resolvedItems, unresolved };
}