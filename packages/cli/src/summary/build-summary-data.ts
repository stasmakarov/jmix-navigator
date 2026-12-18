import path from 'node:path';

import type { ProjectScanResult } from '@jmix-navigator/core';

import type { SummaryData } from './types.js';
import { mapProvenance } from './types.js';

export function buildSummaryData(
  scan: ProjectScanResult,
  scanDurationMs: number,
): SummaryData {
  const projectName =
    scan.projectProperties?.projectName.value ?? path.basename(scan.workspaceRoot);

  const violations = scan.diagnostics.filter((d) => d.status === 'violation').length;
  const unknown = scan.diagnostics.filter((d) => d.status === 'unknown').length;

  return {
    projectName,
    jmix: {
      detected: scan.jmix.isJmixProject,
      version: scan.jmix.jmixVersion,
      provenance: scan.jmix.provenance.map(mapProvenance),
    },
    modules: scan.modules.map((mod) => ({
      name: mod.name,
      projectPath: mod.projectPath,
      directory: mod.directory,
    })),
    counts: {
      entities: scan.entities.length,
      views: scan.views.length,
      roles: scan.roles.length,
      enums: scan.enums.length,
      liquibaseChangesets: scan.liquibaseChangesets.length,
      messageEntries: scan.messageEntries.length,
      menuItems: scan.menuItems.length,
    },
    scanIssues: {
      gaps: scan.gaps.length,
      unresolved: scan.unresolved.length,
      conflicts: scan.conflicts.length,
    },
    diagnostics: {
      violations,
      unknown,
    },
    scanDurationMs: Math.round(scanDurationMs),
  };
}