import {
  analyzeModuleMap,
  computeModelRevision,
  readArchConfigFromWorkspace,
  runArchitectureDiagnostics,
  runRoleMenuChecks,
  scanProject,
  type ArchitectureDiagnosticsResult,
  type ModuleMapResult,
  type ParsedArchConfig,
  type ProjectScanResult,
  type RoleMenuCheckFinding,
} from '@jmix-navigator/core';

export interface ArchitectureWorkspaceContext {
  scan: ProjectScanResult;
  moduleMap: ModuleMapResult;
  archConfig: ParsedArchConfig;
  architecture: ArchitectureDiagnosticsResult;
  roleMenuFindings: RoleMenuCheckFinding[];
  modelRevision: string;
}

export async function loadArchitectureWorkspaceContext(
  workspaceRoot: string,
): Promise<ArchitectureWorkspaceContext> {
  const [scan, moduleMap] = await Promise.all([
    scanProject(workspaceRoot),
    analyzeModuleMap(workspaceRoot, { respectCursorIgnore: true }),
  ]);
  const archConfig = readArchConfigFromWorkspace(workspaceRoot, { moduleMap });
  const architecture = runArchitectureDiagnostics(workspaceRoot, scan, moduleMap, archConfig, {
    respectCursorIgnore: true,
  });
  const roleMenuFindings = runRoleMenuChecks(scan, {
    workspaceRoot,
    respectCursorIgnore: true,
  });

  return {
    scan,
    moduleMap,
    archConfig,
    architecture,
    roleMenuFindings,
    modelRevision: computeModelRevision(scan),
  };
}

/** Alias matching architecture API naming in specs. */
export const loadArchConfig = readArchConfigFromWorkspace;