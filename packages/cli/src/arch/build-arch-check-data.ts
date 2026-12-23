import type {
  ArchitectureDiagnosticsResult,
  RoleMenuCheckFinding,
} from '@jmix-navigator/core';

import { summarizeArchCheck } from './format-arch-md.js';

export interface ArchCheckData {
  architecture: {
    findings: ArchitectureDiagnosticsResult['findings'];
    suppressed: ArchitectureDiagnosticsResult['suppressed'];
    suppressedCount: number;
  };
  roleMenu: RoleMenuCheckFinding[];
  summary: ReturnType<typeof summarizeArchCheck>;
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