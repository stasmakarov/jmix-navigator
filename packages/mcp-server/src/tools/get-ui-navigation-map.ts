import {
  SCHEMA_VERSION,
  buildUiNavigationMap,
  renderUiNavigationMermaid,
  type UiNavigationMap,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { filterUiNavigationMapByViewId } from './projection-helpers.js';

export type UiNavigationOutputFormat = 'json' | 'mermaid';

export interface GetUiNavigationMapInput {
  format?: UiNavigationOutputFormat;
  viewId?: string;
}

export type GetUiNavigationMapData = UiNavigationMap & { mermaid?: string };

function projectViewIds(snapshotView: SnapshotView): Set<string> {
  const ids = new Set<string>();
  for (const view of snapshotView.scan.views) {
    ids.add(view.viewId);
  }
  return ids;
}

export function runGetUiNavigationMap(
  snapshotView: SnapshotView,
  input: GetUiNavigationMapInput,
  workspaceRoot: string,
) {
  const format = input.format ?? 'json';
  let map = buildUiNavigationMap(workspaceRoot, snapshotView.scan, { respectCursorIgnore: true });

  const viewIdFilter = input.viewId?.trim();
  if (viewIdFilter) {
    if (!projectViewIds(snapshotView).has(viewIdFilter)) {
      const envelope = buildMcpEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        modelRevision: snapshotView.modelRevision,
        truncated: false,
        stale: snapshotView.stale,
        data: { viewId: viewIdFilter },
      });
      return mcpToolError(envelope, `Unknown view: "${viewIdFilter}"`, workspaceRoot);
    }
    map = filterUiNavigationMapByViewId(map, viewIdFilter);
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