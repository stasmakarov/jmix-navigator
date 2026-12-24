import {
  SCHEMA_VERSION,
  buildUiNavigationMap,
  renderUiNavigationMermaid,
  type UiNavigationMap,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { filterUiNavigationMapByViewId } from './projection-helpers.js';

export type UiNavigationOutputFormat = 'json' | 'mermaid';

export interface GetUiNavigationMapInput {
  format?: UiNavigationOutputFormat;
  viewId?: string;
}

export type GetUiNavigationMapData = UiNavigationMap & { mermaid?: string };

export function runGetUiNavigationMap(
  snapshotView: SnapshotView,
  input: GetUiNavigationMapInput,
  workspaceRoot: string,
) {
  const format = input.format ?? 'json';
  let map = buildUiNavigationMap(workspaceRoot, snapshotView.scan, { respectCursorIgnore: true });

  if (input.viewId?.trim()) {
    map = filterUiNavigationMapByViewId(map, input.viewId.trim());
  }

  const data: GetUiNavigationMapData = { ...map };
  if (format === 'mermaid') {
    data.mermaid = renderUiNavigationMermaid(map, { hideUnreachable: false });
  }

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_ui_navigation_map: ${map.edges.length} edge(s), ${map.unreachableViewCandidates.length} unreachable candidate(s)`,
    workspaceRoot,
  );
}