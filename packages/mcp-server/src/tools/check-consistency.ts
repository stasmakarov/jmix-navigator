import {
  analyzeModuleMap,
  DIAGNOSTIC_RULE_IDS,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
  runRoleMenuChecks,
  SCHEMA_VERSION,
  buildCheckConsistency,
  parseDiagnosticRuleFilter,
} from '@jmix-navigator/core';

import { buildArchCheckData, type ArchCheckData } from '../arch-check-data.js';
import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface CheckConsistencyInput {
  rules?: string[];
  module?: string;
  file?: string;
  includeScanIssues?: boolean;
  /** When true, attach BP-01…BP-10 + role/menu diagnostics (same model as `arch check`). */
  includeArchitecture?: boolean;
  limit?: number;
  cursor?: string;
}

export interface CheckConsistencyData {
  findings: unknown[];
  summary: {
    violations: number;
    unknown: number;
    scanIssues: number;
    excluded: number;
  };
  total: number;
  nextCursor: string | null;
  /** Present only when `includeArchitecture` is true. */
  architecture?: ArchCheckData;
}

export async function runCheckConsistency(
  snapshotView: SnapshotView,
  input: CheckConsistencyInput,
  workspaceRoot: string,
) {
  const ruleValues = input.rules ?? [];
  const ruleFilter = parseDiagnosticRuleFilter(ruleValues);
  if (ruleFilter.unknown.length > 0) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: null,
    });
    const valid = [...DIAGNOSTIC_RULE_IDS].join(', ');
    return mcpToolError(
      envelope,
      `Unknown diagnostic rule id(s): ${ruleFilter.unknown.join(', ')}. Valid ids: ${valid}`,
      workspaceRoot,
    );
  }

  const built = buildCheckConsistency(snapshotView.scan, {
    workspaceRoot,
    ruleFilter,
    module: input.module,
    file: input.file,
    includeScanIssues: input.includeScanIssues === true,
  });

  const paged = paginateArray(built.findings, snapshotView.modelRevision, {
    tool: 'check_consistency',
    filters: {
      rules: input.rules ?? null,
      module: input.module ?? null,
      file: input.file ?? null,
      includeScanIssues: input.includeScanIssues === true,
    },
  }, {
    limit: input.limit,
    cursor: input.cursor,
  });

  if (paged.cursorError) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        summary: built.summary,
        total: built.findings.length,
        nextCursor: null,
        findings: [],
      } satisfies CheckConsistencyData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: CheckConsistencyData = {
    findings: paged.page.items,
    summary: built.summary,
    total: paged.page.total,
    nextCursor: paged.page.nextCursor,
  };

  if (input.includeArchitecture === true) {
    const moduleMap = await analyzeModuleMap(workspaceRoot, { respectCursorIgnore: true });
    const archConfig = readArchConfigFromWorkspace(workspaceRoot, { moduleMap });
    const architecture = runArchitectureDiagnostics(
      workspaceRoot,
      snapshotView.scan,
      moduleMap,
      archConfig,
      { respectCursorIgnore: true },
    );
    const roleMenu = runRoleMenuChecks(snapshotView.scan, {
      workspaceRoot,
      respectCursorIgnore: true,
    });
    data.architecture = buildArchCheckData(architecture, roleMenu);
  }

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: paged.page.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [
    `check_consistency: ${built.summary.violations} violation(s), ${built.summary.unknown} unknown, ${built.summary.scanIssues} scan issue(s)${built.summary.excluded > 0 ? `, ${built.summary.excluded} excluded by .cursorignore` : ''}`,
    `showing ${paged.page.items.length} of ${paged.page.total} finding(s)`,
  ];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}