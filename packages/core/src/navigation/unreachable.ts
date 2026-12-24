import type { ViewFact } from '../model/index.js';
import type { UiNavigationEdge, UnreachableViewCandidate } from './types.js';

const ENTRY_VIEW_ID_RE =
  /(?:^|\.)MainView$|(?:^|\.)LoginView$|^Login$|^MainView$|fixture\.MainView/i;

function isEntryOrSystemView(view: ViewFact): boolean {
  if (view.orphanDescriptor && !view.controllerFile) {
    return true;
  }
  if (ENTRY_VIEW_ID_RE.test(view.viewId)) {
    return true;
  }
  if (view.controllerClassName && ENTRY_VIEW_ID_RE.test(view.controllerClassName)) {
    return true;
  }
  const route = view.route?.trim();
  if (route === '' || route === '/') {
    return true;
  }
  if (view.descriptorFile?.includes('main-view.xml') && !view.route) {
    return true;
  }
  return false;
}

export function computeUnreachableViewCandidates(
  views: ViewFact[],
  edges: UiNavigationEdge[],
): UnreachableViewCandidate[] {
  const incoming = new Set<string>();
  for (const edge of edges) {
    if (edge.toViewId) {
      incoming.add(edge.toViewId);
    }
  }

  const byViewId = new Map<string, UnreachableViewCandidate>();
  for (const view of views) {
    if (isEntryOrSystemView(view)) {
      continue;
    }
    if (incoming.has(view.viewId)) {
      continue;
    }
    if (byViewId.has(view.viewId)) {
      continue;
    }
    byViewId.set(view.viewId, {
      viewId: view.viewId,
      viewNodeId: view.id,
      reason:
        'Candidate unreachable view: no incoming menuOpensView, navigatesTo, or opensDialog edge in the scanned project; may still be reachable via dynamic navigation, deep links, or code outside the scan.',
    });
  }

  return [...byViewId.values()].sort((a, b) => a.viewId.localeCompare(b.viewId));
}