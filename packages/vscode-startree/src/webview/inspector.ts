import type { PoincareEventMap } from '@digitilius/poincare';

import { isEntityNodeId, isViewNodeId } from '../node-actions.js';

export type SelectionChangePayload = PoincareEventMap['selectionChange'];

export interface InspectorState {
  nodeId: string;
  visible: boolean;
  showUiNav: boolean;
  showEntitySlice: boolean;
  rows: Array<[string, string]>;
}

export function firstSelectedNodeId(payload: SelectionChangePayload): string | undefined {
  const id = payload.selection[0];
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

export function buildInspectorState(
  nodeId: string,
  node?: { label: string; metadata?: Record<string, unknown> },
): InspectorState {
  const md = node?.metadata ?? {};
  const kind = String(md.kind ?? '—');
  const rows: Array<[string, string]> = [
    ['Label', node?.label ?? nodeId],
    ['Kind', kind],
  ];
  if (md.module) {
    rows.push(['Module', String(md.module)]);
  }
  if (md.subtitle) {
    rows.push(['Subtitle', String(md.subtitle)]);
  }
  if (md.badge) {
    rows.push(['Badge', String(md.badge)]);
  }
  if (md.confidence) {
    rows.push(['Confidence', String(md.confidence)]);
  }
  if (md.file) {
    rows.push(['File', String(md.file)]);
  }
  return {
    nodeId,
    visible: true,
    showUiNav: isViewNodeId(nodeId),
    showEntitySlice: isEntityNodeId(nodeId),
    rows,
  };
}