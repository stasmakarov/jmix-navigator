import {
  SCHEMA_VERSION,
  buildSemanticDiff,
  renderSemanticDiffMarkdown,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { serializeSemanticDiffForJson } from './projection-helpers.js';
import { truncateMarkdown } from '../truncate.js';

export type SemanticDiffOutputFormat = 'markdown' | 'json';

const DEFAULT_MARKDOWN_MAX_CHARS = 120_000;

export interface GetSemanticDiffInput {
  baseRef: string;
  headRef?: string;
  format?: SemanticDiffOutputFormat;
  maxChars?: number;
}

export type GetSemanticDiffData =
  | { baseRef: string; headRef: string; markdown: string }
  | { baseRef: string; headRef: string; diff: Record<string, unknown> };

export async function runGetSemanticDiff(
  snapshotView: SnapshotView,
  input: GetSemanticDiffInput,
  workspaceRoot: string,
) {
  const baseRef = input.baseRef.trim();
  if (!baseRef) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    return mcpToolError(envelope, 'get_semantic_diff requires baseRef', workspaceRoot);
  }

  const format = input.format ?? 'markdown';

  try {
    const diff = await buildSemanticDiff(workspaceRoot, {
      baseRef,
      headRef: input.headRef,
      currentModel: snapshotView.scan,
      respectCursorIgnore: true,
    });

    const headRef = diff.headRef;
    let truncated = false;

    if (format === 'json') {
      const data: GetSemanticDiffData = {
        baseRef,
        headRef,
        diff: serializeSemanticDiffForJson(diff),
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
        `get_semantic_diff: entities +${diff.summary.entities.added}/-${diff.summary.entities.removed}/~${diff.summary.entities.modified}`,
        workspaceRoot,
      );
    }

    const markdownRaw = renderSemanticDiffMarkdown(diff);
    const maxChars = input.maxChars ?? DEFAULT_MARKDOWN_MAX_CHARS;
    const { text: markdown, truncated: mdTruncated } = truncateMarkdown(markdownRaw, maxChars);
    truncated = mdTruncated;

    const data: GetSemanticDiffData = { baseRef, headRef, markdown };
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated,
      stale: snapshotView.stale,
      data,
    });
    return mcpToolSuccess(
      envelope,
      `get_semantic_diff: markdown report (${diff.summary.entities.modified} entities modified)`,
      workspaceRoot,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: { baseRef, headRef: input.headRef ?? 'HEAD' },
    });
    return mcpToolError(envelope, `Semantic diff failed: ${message}`, workspaceRoot);
  }
}