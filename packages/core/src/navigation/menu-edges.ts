import type { MenuItemFact } from '../model/index.js';
import type { UiNavigationEdge } from './types.js';
import { lineSnippet } from './snippet.js';

function edgeId(parts: string[]): string {
  return parts.join('|');
}

export function buildMenuOpensViewEdges(
  menuItems: MenuItemFact[],
  fileContents: Map<string, string>,
): UiNavigationEdge[] {
  const edges: UiNavigationEdge[] = [];
  for (const item of menuItems) {
    if (item.menuItemKind !== 'item') {
      continue;
    }
    const targetViewId = item.resolvedViewId ?? item.viewId;
    if (!targetViewId) {
      continue;
    }
    const file = item.provenance.file.replace(/\\/g, '/');
    const source = fileContents.get(file) ?? '';
    const line = item.provenance.line;
    edges.push({
      id: edgeId(['menuOpensView', item.itemId, targetViewId, file, String(line)]),
      kind: 'menuOpensView',
      fromViewId: `menu:${item.itemId}`,
      toViewId: targetViewId,
      confidence: item.resolvedViewId ? 'explicit' : 'derived',
      sourceKind: 'menu',
      evidence: [
        {
          file,
          line,
          snippet: source ? lineSnippet(source, line) : `menu item ${item.itemId} → ${targetViewId}`,
        },
      ],
    });
  }
  edges.sort((a, b) => a.toViewId!.localeCompare(b.toViewId!));
  return edges;
}