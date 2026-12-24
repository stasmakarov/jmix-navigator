import type { ViewFact } from '../model/index.js';
import type { UiNavigationEdge } from './types.js';

const DIALOG_MODE_RE = /@DialogMode\b/;

export function viewHasDialogMode(sourceByControllerFile: Map<string, string>, view: ViewFact): boolean {
  if (!view.controllerFile) {
    return false;
  }
  const src = sourceByControllerFile.get(view.controllerFile.replace(/\\/g, '/'));
  return src ? DIALOG_MODE_RE.test(src) : false;
}

/** Promote navigation into @DialogMode targets to opensDialog (Jmix opens them as modal). */
export function applyDialogModeTargetKind(
  edges: UiNavigationEdge[],
  views: ViewFact[],
  sourceByFile: Map<string, string>,
): UiNavigationEdge[] {
  const viewsById = new Map(views.map((v) => [v.viewId, v]));
  return edges.map((edge) => {
    if (edge.kind !== 'navigatesTo' || !edge.toViewId) {
      return edge;
    }
    if (edge.sourceKind !== 'xml-action' && edge.sourceKind !== 'xml-control') {
      return edge;
    }
    const target = viewsById.get(edge.toViewId);
    if (!target || !viewHasDialogMode(sourceByFile, target)) {
      return edge;
    }
    return { ...edge, kind: 'opensDialog' as const };
  });
}