import {
  SCHEMA_VERSION,
  listRolesForEntity,
  prepareRolesForEntityForExport,
  resolveEntityContextTarget,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface RolesForEntityInput {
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

export interface RolesForEntityData {
  target: string;
  entityId?: string;
  matchCount?: number;
  roles?: unknown[];
  candidates?: EntityContextCandidateSummary[];
}

function moduleNameFor(snapshotView: SnapshotView, moduleId: string): string | undefined {
  return snapshotView.scan.modules.find((m) => m.id === moduleId)?.name;
}

export function runRolesForEntity(
  snapshotView: SnapshotView,
  input: RolesForEntityInput,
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
    return mcpToolError(envelope, 'roles_for_entity requires a non-empty target', workspaceRoot);
  }

  const resolved = resolveEntityContextTarget(snapshotView.scan, target);

  if (resolved.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies RolesForEntityData,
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
      data: { target, candidates } satisfies RolesForEntityData,
    });
    return mcpToolError(envelope, message, workspaceRoot);
  }

  const listed = listRolesForEntity(snapshotView.scan, resolved.entityId, {
    limit: input.limit,
  });
  const roles = prepareRolesForEntityForExport(listed.roles, workspaceRoot);

  const data: RolesForEntityData = {
    target,
    entityId: listed.entityId,
    matchCount: listed.matchCount,
    roles,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: listed.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `roles_for_entity: ${listed.matchCount} resource role(s) with entity/attribute policies (not effective user permissions)`,
    ...roles.map(
      (r) =>
        `- ${r.code} (${r.grantKind}) actions: ${r.actions.join(', ') || '—'} @ ${r.roleSource.file}:${r.roleSource.line}`,
    ),
  ];
  if (listed.truncated) {
    lines.push('(truncated to limit)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}