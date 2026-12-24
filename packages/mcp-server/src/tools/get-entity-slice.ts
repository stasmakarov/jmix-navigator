import {
  SCHEMA_VERSION,
  buildEntitySliceByModule,
  renderEntitySliceMermaid,
  type EntitySliceByModule,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export type EntitySliceOutputFormat = 'json' | 'mermaid';

export interface GetEntitySliceInput {
  /** Entity node id, FQN, Jmix entity name, or simple class name (groups in the slice are per Gradle module). */
  target: string;
  format?: EntitySliceOutputFormat;
}

export type GetEntitySliceData =
  | { target: string; slice: EntitySliceByModule; mermaid?: string }
  | { target: string; candidates?: { entityId: string }[] };

export function runGetEntitySlice(
  snapshotView: SnapshotView,
  input: GetEntitySliceInput,
  workspaceRoot: string,
) {
  const target = input.target.trim();
  const format = input.format ?? 'json';

  if (!target) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target },
    });
    return mcpToolError(envelope, 'get_entity_slice requires a non-empty target', workspaceRoot);
  }

  const result = buildEntitySliceByModule(snapshotView.scan, target, {
    workspaceRoot,
    respectCursorIgnore: true,
  });

  if (result.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target },
    });
    return mcpToolError(envelope, `Unknown entity: "${target}"`, workspaceRoot);
  }

  if (result.status === 'ambiguous') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        target,
        candidates: result.entityIds.map((entityId) => ({ entityId })),
      },
    });
    return mcpToolError(
      envelope,
      `Target "${target}" is ambiguous (${result.entityIds.length} entities). Disambiguate with FQN or node id.`,
      workspaceRoot,
    );
  }

  const data: GetEntitySliceData =
    format === 'mermaid'
      ? { target, slice: result.slice, mermaid: renderEntitySliceMermaid(result.slice) }
      : { target, slice: result.slice };

  const groupCount = result.slice.groups.length;
  const itemCount = result.slice.groups.reduce((n, g) => n + g.items.length, 0);

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_entity_slice: ${groupCount} module group(s), ${itemCount} item(s) for ${result.slice.entityLabel}`,
    workspaceRoot,
  );
}