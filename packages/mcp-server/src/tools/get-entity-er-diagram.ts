import {
  SCHEMA_VERSION,
  renderEntityErMermaid,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { collectErEntityIds, resolveEntityTargetOrThrow } from './projection-helpers.js';

export interface GetEntityErDiagramInput {
  entityName: string;
  depth?: number;
  interModuleOnly?: boolean;
}

export interface GetEntityErDiagramData {
  entityName: string;
  entityIds: string[];
  mermaid: string;
}

export function runGetEntityErDiagram(
  snapshotView: SnapshotView,
  input: GetEntityErDiagramInput,
  workspaceRoot: string,
) {
  const entityName = input.entityName.trim();
  if (!entityName) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'get_entity_er_diagram requires entityName', workspaceRoot);
  }

  const resolved = resolveEntityTargetOrThrow(snapshotView.scan, entityName);
  if (!resolved.ok) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data:
        resolved.kind === 'ambiguous'
          ? { entityName, candidates: resolved.entityIds?.map((id) => ({ entityId: id })) }
          : { entityName },
    });
    const message =
      resolved.kind === 'ambiguous'
        ? `Entity "${entityName}" is ambiguous (${resolved.entityIds?.length ?? 0} matches)`
        : `Unknown entity: "${entityName}"`;
    return mcpToolError(envelope, message, workspaceRoot);
  }

  const depth = Math.min(Math.max(input.depth ?? 1, 1), 3);
  const interModuleOnly = input.interModuleOnly === true;
  const entityIds = collectErEntityIds(
    snapshotView.scan,
    resolved.entityId,
    depth,
    interModuleOnly,
  );
  const mermaid = renderEntityErMermaid(snapshotView.scan, { entityIds, interModuleOnly });

  const data: GetEntityErDiagramData = {
    entityName,
    entityIds,
    mermaid,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_entity_er_diagram: ${entityIds.length} entit${entityIds.length === 1 ? 'y' : 'ies'} at depth ${depth}`,
    workspaceRoot,
  );
}