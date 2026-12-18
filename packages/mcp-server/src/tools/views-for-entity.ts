import {
  SCHEMA_VERSION,
  listViewsForEntity,
  prepareViewsForEntityForExport,
  resolveEntityContextTarget,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface ViewsForEntityInput {
  target: string;
  limit?: number;
}

export interface EntityContextCandidateSummary {
  id: string;
  fqn: string;
  entityName: string;
  module?: string;
  source: { file: string; line: number };
  resolution: 'ambiguous';
}

export interface ViewsForEntityData {
  target: string;
  entityId?: string;
  matchCount?: number;
  views?: unknown[];
  candidates?: EntityContextCandidateSummary[];
}

function moduleNameFor(snapshotView: SnapshotView, moduleId: string): string | undefined {
  return snapshotView.scan.modules.find((m) => m.id === moduleId)?.name;
}

export function runViewsForEntity(
  snapshotView: SnapshotView,
  input: ViewsForEntityInput,
  workspaceRoot: string,
) {
  const target = input.target.trim();
  if (!target) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'views_for_entity requires a non-empty target', workspaceRoot);
  }

  const resolved = resolveEntityContextTarget(snapshotView.scan, target);

  if (resolved.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies ViewsForEntityData,
    });
    return mcpToolError(envelope, `No entity matched target "${target}"`, workspaceRoot);
  }

  if (resolved.status === 'ambiguous') {
    const candidates: EntityContextCandidateSummary[] = resolved.matches.map((m) => {
      const entity = snapshotView.scan.entities.find((e) => e.id === m.nodeId);
      return {
        id: m.nodeId,
        fqn: m.fqn,
        entityName: m.entityName,
        module: entity ? moduleNameFor(snapshotView, entity.moduleId) : undefined,
        source: { file: m.provenance.file, line: m.provenance.line },
        resolution: 'ambiguous',
      };
    });

    const message = [
      `Target "${target}" is ambiguous (${candidates.length} entities):`,
      ...candidates.map((c) => `  - ${c.id} ${c.fqn}${c.module ? ` [${c.module}]` : ''}`),
    ].join('\n');

    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target, candidates } satisfies ViewsForEntityData,
    });
    return mcpToolError(envelope, message, workspaceRoot);
  }

  const listed = listViewsForEntity(snapshotView.scan, resolved.entityId, {
    limit: input.limit,
  });
  const views = prepareViewsForEntityForExport(listed.views, workspaceRoot);

  const data: ViewsForEntityData = {
    target,
    entityId: listed.entityId,
    matchCount: listed.matchCount,
    views,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: listed.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `views_for_entity: ${listed.matchCount} view(s) for entity ${listed.entityId}`,
    ...views.map(
      (v) =>
        `- ${v.viewId} (${v.relationKind}) ${v.controllerSource.file}:${v.controllerSource.line}`,
    ),
  ];
  if (listed.truncated) {
    lines.push('(truncated to limit)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}