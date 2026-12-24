import type {
  RenderUiNavigationMermaidOptions,
  UiNavigationEdge,
  UiNavigationMap,
} from './types.js';

function sanitizeId(raw: string): string {
  return `v_${raw.replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

function labelForView(viewId: string): string {
  return viewId.replace(/"/g, "'");
}

function edgeStyle(kind: UiNavigationEdge['kind']): string {
  switch (kind) {
    case 'opensDialog':
      return '-.->';
    case 'menuOpensView':
      return '==>';
    default:
      return '-->';
  }
}

export function renderUiNavigationMermaid(
  map: UiNavigationMap,
  options: RenderUiNavigationMermaidOptions = {},
): string {
  const maxNodes = options.maxNodes ?? 200;
  const unreachableIds = new Set(map.unreachableViewCandidates.map((c) => c.viewId));
  const nodeIds = new Set<string>();

  for (const edge of map.edges) {
    if (edge.fromViewId.startsWith('menu:')) {
      nodeIds.add(edge.fromViewId);
    } else {
      nodeIds.add(edge.fromViewId);
    }
    if (edge.toViewId) {
      if (options.hideUnreachable && unreachableIds.has(edge.toViewId)) {
        continue;
      }
      nodeIds.add(edge.toViewId);
    }
  }

  const nodes = [...nodeIds].sort().slice(0, maxNodes);
  const visible = new Set(nodes);
  const lines: string[] = ['flowchart LR'];

  for (const id of nodes) {
    const mid = sanitizeId(id);
    const text = labelForView(id.startsWith('menu:') ? id.slice(5) : id);
    const suffix = unreachableIds.has(id) ? ' ?' : '';
    lines.push(`  ${mid}["${text}${suffix}"]`);
  }

  const edgesSorted = [...map.edges].sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) ||
      a.fromViewId.localeCompare(b.fromViewId) ||
      (a.toViewId ?? '').localeCompare(b.toViewId ?? ''),
  );

  for (const edge of edgesSorted) {
    if (!edge.toViewId || !visible.has(edge.fromViewId) || !visible.has(edge.toViewId)) {
      continue;
    }
    const from = sanitizeId(edge.fromViewId);
    const to = sanitizeId(edge.toViewId);
    const arrow = edgeStyle(edge.kind);
    const conf = edge.confidence;
    lines.push(`  ${from} ${arrow}|${edge.kind} (${conf})| ${to}`);
  }

  return `${lines.join('\n')}\n`;
}