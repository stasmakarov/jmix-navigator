import type { SummaryData } from './types.js';

function provenanceLine(file: string, line: number, confidence: string): string {
  return `${file}:${line} (${confidence})`;
}

export function formatSummaryText(data: SummaryData, workspaceRoot: string): string {
  const lines: string[] = [];

  lines.push(`Project: ${data.projectName}`);
  lines.push(`Workspace: ${workspaceRoot}`);
  lines.push(`Jmix: ${data.jmix.detected ? 'yes' : 'no'}`);
  if (data.jmix.version) {
    lines.push(`Jmix version: ${data.jmix.version}`);
  }
  if (data.jmix.provenance.length > 0) {
    lines.push('Jmix provenance:');
    for (const prov of data.jmix.provenance) {
      lines.push(`  - ${provenanceLine(prov.file, prov.line, prov.confidence)}`);
    }
  }
  lines.push(`Scan: ${data.scanDurationMs} ms`);
  lines.push('');

  lines.push(`Modules (${data.modules.length}):`);
  for (const mod of data.modules) {
    lines.push(`  - ${mod.name} (${mod.directory})`);
  }
  lines.push('');

  lines.push('Counts:');
  lines.push(`  entities: ${data.counts.entities}`);
  lines.push(`  views: ${data.counts.views}`);
  lines.push(`  roles: ${data.counts.roles}`);
  lines.push(`  enums: ${data.counts.enums}`);
  lines.push(`  liquibase changesets: ${data.counts.liquibaseChangesets}`);
  lines.push(`  message entries: ${data.counts.messageEntries}`);
  lines.push(`  menu items: ${data.counts.menuItems}`);
  lines.push('');

  lines.push('Scan issues:');
  lines.push(`  gaps: ${data.scanIssues.gaps}`);
  lines.push(`  unresolved: ${data.scanIssues.unresolved}`);
  lines.push(`  conflicts: ${data.scanIssues.conflicts}`);
  lines.push('');

  lines.push('Diagnostics:');
  lines.push(`  violations: ${data.diagnostics.violations}`);
  lines.push(`  unknown: ${data.diagnostics.unknown}`);

  return `${lines.join('\n')}\n`;
}