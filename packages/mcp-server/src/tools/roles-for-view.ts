import {
  SCHEMA_VERSION,
  listRolesForView,
  prepareRolesForViewForExport,
  resolveViewContextTarget,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface RolesForViewInput {
  target: string;
  limit?: number;
}

export interface ViewContextCandidateSummary {
  id: string;
  viewId: string;
  controllerFqn?: string;
  module?: string;
  source: { file: string; line: number };
  resolution: 'ambiguous';
}

export interface RolesForViewData {
  target: string;
  viewId?: string;
  matchCount?: number;
  roles?: unknown[];
  menuItems?: unknown[];
  candidates?: ViewContextCandidateSummary[];
}

function moduleNameFor(snapshotView: SnapshotView, moduleId: string): string | undefined {
  return snapshotView.scan.modules.find((m) => m.id === moduleId)?.name;
}

export function runRolesForView(
  snapshotView: SnapshotView,
  input: RolesForViewInput,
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
    return mcpToolError(envelope, 'roles_for_view requires a non-empty target', workspaceRoot);
  }

  const resolved = resolveViewContextTarget(snapshotView.scan, target);

  if (resolved.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies RolesForViewData,
    });
    return mcpToolError(envelope, `No view matched target "${target}"`, workspaceRoot);
  }

  if (resolved.status === 'ambiguous') {
    const candidates: ViewContextCandidateSummary[] = resolved.matches.map((m) => {
      const view = snapshotView.scan.views.find((v) => v.id === m.nodeId);
      return {
        id: m.nodeId,
        viewId: m.viewId,
        controllerFqn: view?.controllerFqn,
        module: view ? moduleNameFor(snapshotView, view.moduleId) : undefined,
        source: { file: m.provenance.file, line: m.provenance.line },
        resolution: 'ambiguous',
      };
    });

    const message = [
      `Target "${target}" is ambiguous (${candidates.length} views):`,
      ...candidates.map(
        (c) => `  - ${c.id} ${c.viewId}${c.module ? ` [${c.module}]` : ''}`,
      ),
    ].join('\n');

    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target, candidates } satisfies RolesForViewData,
    });
    return mcpToolError(envelope, message, workspaceRoot);
  }

  const listed = listRolesForView(snapshotView.scan, resolved.viewNodeId, {
    limit: input.limit,
  });
  if (!listed) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies RolesForViewData,
    });
    return mcpToolError(envelope, `No view matched target "${target}"`, workspaceRoot);
  }

  const prepared = prepareRolesForViewForExport(listed, workspaceRoot);

  const data: RolesForViewData = {
    target,
    viewId: prepared.viewId,
    matchCount: prepared.matchCount,
    roles: prepared.roles,
    menuItems: prepared.menuItems,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: prepared.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `roles_for_view: ${prepared.matchCount} role(s) with view policies for ${prepared.viewId} (not effective user permissions)`,
    ...prepared.roles.map((r) => {
      const grant = r.policies[0]?.grantKind ?? 'explicit';
      return `- ${r.code} (${grant}) @ ${r.roleSource.file}:${r.roleSource.line}`;
    }),
  ];
  if (prepared.menuItems.length > 0) {
    lines.push('Menu items:');
    for (const m of prepared.menuItems) {
      lines.push(`  - ${m.itemId} "${m.title}"`);
    }
  }
  if (prepared.truncated) {
    lines.push('(truncated to limit)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}