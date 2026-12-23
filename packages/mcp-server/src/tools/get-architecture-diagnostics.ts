import {
  analyzeModuleMap,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
  runRoleMenuChecks,
  SCHEMA_VERSION,
} from '@jmix-navigator/core';

import { buildArchCheckData } from '../arch-check-data.js';
import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetArchitectureDiagnosticsInput {
  includeRoleMenuChecks?: boolean;
  includeSuppressed?: boolean;
}

export async function runGetArchitectureDiagnostics(
  snapshotView: SnapshotView,
  input: GetArchitectureDiagnosticsInput,
  workspaceRoot: string,
) {
  const includeRoleMenu = input.includeRoleMenuChecks !== false;
  const includeSuppressed = input.includeSuppressed !== false;

  const moduleMap = await analyzeModuleMap(workspaceRoot, { respectCursorIgnore: true });
  const archConfig = readArchConfigFromWorkspace(workspaceRoot, { moduleMap });
  const architecture = runArchitectureDiagnostics(
    workspaceRoot,
    snapshotView.scan,
    moduleMap,
    archConfig,
    { respectCursorIgnore: true },
  );
  const roleMenu = includeRoleMenu
    ? runRoleMenuChecks(snapshotView.scan, { workspaceRoot, respectCursorIgnore: true })
    : [];

  const data = buildArchCheckData(architecture, roleMenu, {
    includeSuppressedDetails: includeSuppressed,
  });

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_architecture_diagnostics: ${data.summary.activeCount} active BP finding(s), ${data.summary.suppressedCount} suppressed, ${data.roleMenu.length} role/menu row(s)`,
    workspaceRoot,
  );
}