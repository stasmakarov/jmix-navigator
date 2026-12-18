import {
  SCHEMA_VERSION,
  buildEntityCardModel,
  formatEntityContextMarkdown,
  prepareEntityCardModelForExport,
  resolveEntityContextTarget,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { truncateMarkdown } from '../truncate.js';

export interface GetEntityContextInput {
  target: string;
  maxChars?: number;
}

export interface EntityContextCandidateSummary {
  id: string;
  fqn: string;
  entityName: string;
  module?: string;
  source: { file: string; line: number };
  resolution: 'ambiguous';
}

export interface GetEntityContextData {
  target: string;
  entity?: unknown;
  markdown?: string;
  candidates?: EntityContextCandidateSummary[];
}

function moduleNameFor(
  snapshotView: SnapshotView,
  moduleId: string,
): string | undefined {
  return snapshotView.scan.modules.find((m) => m.id === moduleId)?.name;
}

export function runGetEntityContext(
  snapshotView: SnapshotView,
  input: GetEntityContextInput,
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
    return mcpToolError(envelope, 'get_entity_context requires a non-empty target', workspaceRoot);
  }

  const resolved = resolveEntityContextTarget(snapshotView.scan, target);

  if (resolved.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies GetEntityContextData,
    });
    return mcpToolError(
      envelope,
      `No entity matched target "${target}"`,
      workspaceRoot,
    );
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
      data: { target, candidates } satisfies GetEntityContextData,
    });

    return mcpToolError(envelope, message, workspaceRoot);
  }

  const built = buildEntityCardModel(snapshotView.scan, resolved.entityId);
  if (!built) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies GetEntityContextData,
    });
    return mcpToolError(
      envelope,
      `No entity matched target "${target}"`,
      workspaceRoot,
    );
  }

  const { model: entity } = prepareEntityCardModelForExport(built, workspaceRoot);
  let markdown = formatEntityContextMarkdown(snapshotView.scan, resolved.entityId, {
    workspaceRoot,
  });

  const { text: mdOut, truncated: mdTruncated } = truncateMarkdown(
    markdown,
    input.maxChars,
  );
  markdown = mdOut;

  const data: GetEntityContextData = {
    target,
    entity,
    markdown,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: mdTruncated,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(envelope, markdown, workspaceRoot);
}