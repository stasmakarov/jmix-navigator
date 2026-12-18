import {
  SCHEMA_VERSION,
  buildViewContextModel,
  formatViewContextMarkdown,
  prepareViewContextForExport,
  resolveViewContextTarget,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { truncateMarkdown } from '../truncate.js';

export interface GetViewContextInput {
  target: string;
  maxChars?: number;
}

export interface ViewContextCandidateSummary {
  id: string;
  viewId: string;
  controllerFqn?: string;
  module?: string;
  source: { file: string; line: number };
  resolution: 'ambiguous';
}

export interface GetViewContextData {
  target: string;
  view?: unknown;
  markdown?: string;
  candidates?: ViewContextCandidateSummary[];
}

function moduleNameFor(
  snapshotView: SnapshotView,
  moduleId: string,
): string | undefined {
  return snapshotView.scan.modules.find((m) => m.id === moduleId)?.name;
}

export function runGetViewContext(
  snapshotView: SnapshotView,
  input: GetViewContextInput,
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
    return mcpToolError(envelope, 'get_view_context requires a non-empty target', workspaceRoot);
  }

  const resolved = resolveViewContextTarget(snapshotView.scan, target);

  if (resolved.status === 'not_found') {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies GetViewContextData,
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
      data: { target, candidates } satisfies GetViewContextData,
    });

    return mcpToolError(envelope, message, workspaceRoot);
  }

  const built = buildViewContextModel(snapshotView.scan, resolved.viewNodeId);
  if (!built) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { target } satisfies GetViewContextData,
    });
    return mcpToolError(envelope, `No view matched target "${target}"`, workspaceRoot);
  }

  const { model: view } = prepareViewContextForExport(built, workspaceRoot);
  let markdown = formatViewContextMarkdown(snapshotView.scan, resolved.viewNodeId, {
    workspaceRoot,
  });

  const { text: mdOut, truncated: mdTruncated } = truncateMarkdown(
    markdown,
    input.maxChars,
  );
  markdown = mdOut;

  const data: GetViewContextData = {
    target,
    view,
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