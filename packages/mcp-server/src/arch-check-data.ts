import type {
  ArchitectureDiagnosticsResult,
  RoleMenuCheckFinding,
} from '@jmix-navigator/core';

export interface ArchCheckSummary {
  activeCount: number;
  suppressedCount: number;
  errors: number;
  warnings: number;
  info: number;
  roleMenuViolations: number;
  roleMenuUnknown: number;
}

export interface ArchCheckData {
  architecture: {
    findings: ArchitectureDiagnosticsResult['findings'];
    suppressed: ArchitectureDiagnosticsResult['suppressed'];
    suppressedCount: number;
  };
  roleMenu: RoleMenuCheckFinding[];
  summary: ArchCheckSummary;
}

function summarizeArchCheck(
  architecture: ArchitectureDiagnosticsResult,
  roleMenu: RoleMenuCheckFinding[],
): ArchCheckSummary {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  for (const f of architecture.findings) {
    if (f.severity === 'error') {
      errors += 1;
    } else if (f.severity === 'warning') {
      warnings += 1;
    } else {
      info += 1;
    }
  }
  return {
    activeCount: architecture.findings.length,
    suppressedCount: architecture.suppressed.length,
    errors,
    warnings,
    info,
    roleMenuViolations: roleMenu.filter((r) => r.status === 'violation').length,
    roleMenuUnknown: roleMenu.filter((r) => r.status === 'unknown').length,
  };
}

export function buildArchCheckData(
  architecture: ArchitectureDiagnosticsResult,
  roleMenu: RoleMenuCheckFinding[],
  options?: { includeSuppressedDetails?: boolean },
): ArchCheckData {
  const includeSuppressed = options?.includeSuppressedDetails !== false;
  return {
    architecture: {
      findings: architecture.findings,
      suppressed: includeSuppressed ? architecture.suppressed : [],
      suppressedCount: architecture.suppressed.length,
    },
    roleMenu,
    summary: summarizeArchCheck(architecture, roleMenu),
  };
}