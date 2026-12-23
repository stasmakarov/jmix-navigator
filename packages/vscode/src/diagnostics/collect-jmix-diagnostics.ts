import path from 'node:path';

import {
  analyzeModuleMap,
  ARCH_CONFIG_FILE_NAME,
  isArchitectureDiagnosticsOptedIn,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
  runRoleMenuChecks,
  type ArchitectureBpFinding,
  type DiagnosticFinding,
  type ProjectScanResult,
  type RoleMenuCheckFinding,
} from '@jmix-navigator/core';

export const JMIX_DIAGNOSTIC_SOURCE = 'Jmix Navigator';

export type JmixCollectedDiagnostic =
  | { category: 'consistency'; finding: DiagnosticFinding }
  | { category: 'architecture'; finding: ArchitectureBpFinding }
  | { category: 'role-menu'; finding: RoleMenuCheckFinding };

export interface CollectJmixDiagnosticsOptions {
  workspaceRoot: string;
  scan: ProjectScanResult;
  /** When false, BP diagnostics are skipped unless explicitly enabled via rules (see core). */
  includeArchitecture?: boolean;
  includeRoleMenu?: boolean;
  respectCursorIgnore?: boolean;
}

export interface CollectJmixDiagnosticsResult {
  items: JmixCollectedDiagnostic[];
  architectureOptedIn: boolean;
}

export function architectureConfigPresent(workspaceRoot: string): boolean {
  return isArchitectureDiagnosticsOptedIn(workspaceRoot);
}

export async function collectJmixDiagnostics(
  options: CollectJmixDiagnosticsOptions,
): Promise<CollectJmixDiagnosticsResult> {
  const {
    workspaceRoot,
    scan,
    includeArchitecture = true,
    includeRoleMenu = true,
    respectCursorIgnore = true,
  } = options;

  const items: JmixCollectedDiagnostic[] = [];

  for (const finding of scan.diagnostics) {
    items.push({ category: 'consistency', finding });
  }

  const optedIn = includeArchitecture && architectureConfigPresent(workspaceRoot);

  if (optedIn) {
    const moduleMap = await analyzeModuleMap(workspaceRoot, { respectCursorIgnore });
    const archConfigResult = readArchConfigFromWorkspace(workspaceRoot, {
      moduleMap,
      respectCursorIgnore,
    });
    const arch = runArchitectureDiagnostics(workspaceRoot, scan, moduleMap, archConfigResult, {
      respectCursorIgnore,
    });
    for (const finding of arch.findings) {
      items.push({ category: 'architecture', finding });
    }
  }

  if (includeRoleMenu && scan.jmix.isJmixProject) {
    const roleFindings = runRoleMenuChecks(scan, {
      workspaceRoot,
      respectCursorIgnore,
    });
    for (const finding of roleFindings) {
      items.push({ category: 'role-menu', finding });
    }
  }

  return { items, architectureOptedIn: optedIn };
}

/** Stable document key for grouping diagnostics (workspace-relative POSIX). */
export function diagnosticDocumentKey(_workspaceRoot: string, repoRelativeFile: string): string {
  const normalized = repoRelativeFile.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized || normalized === '.') {
    return ARCH_CONFIG_FILE_NAME;
  }
  return path.posix.normalize(normalized);
}