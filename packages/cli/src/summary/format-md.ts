import type { SummaryData } from './types.js';

export function formatSummaryMarkdown(data: SummaryData, workspaceRoot: string): string {
  const lines: string[] = [];

  lines.push(`# Jmix Navigator summary`);
  lines.push('');
  lines.push(`**Project:** ${data.projectName}  `);
  lines.push(`**Workspace:** \`${workspaceRoot}\`  `);
  lines.push(
    `**Jmix:** ${data.jmix.detected ? 'detected' : 'not detected'}${
      data.jmix.version ? ` (${data.jmix.version})` : ''
    }  `,
  );
  lines.push(`**Scan duration:** ${data.scanDurationMs} ms`);
  lines.push('');

  if (data.jmix.provenance.length > 0) {
    lines.push('## Jmix provenance');
    lines.push('');
    for (const prov of data.jmix.provenance) {
      lines.push(
        `- \`${prov.file}:${prov.line}\` (${prov.confidence})`,
      );
    }
    lines.push('');
  }

  lines.push(`## Modules (${data.modules.length})`);
  lines.push('');
  for (const mod of data.modules) {
    lines.push(`- **${mod.name}** — \`${mod.directory}\``);
  }
  lines.push('');

  lines.push('## Counts');
  lines.push('');
  lines.push('| Kind | Count |');
  lines.push('| --- | ---: |');
  lines.push(`| Entities | ${data.counts.entities} |`);
  lines.push(`| Views | ${data.counts.views} |`);
  lines.push(`| Roles | ${data.counts.roles} |`);
  lines.push(`| Enums | ${data.counts.enums} |`);
  lines.push(`| Liquibase changesets | ${data.counts.liquibaseChangesets} |`);
  lines.push(`| Message entries | ${data.counts.messageEntries} |`);
  lines.push(`| Menu items | ${data.counts.menuItems} |`);
  lines.push('');

  lines.push('## Scan issues');
  lines.push('');
  lines.push(`- Gaps: ${data.scanIssues.gaps}`);
  lines.push(`- Unresolved: ${data.scanIssues.unresolved}`);
  lines.push(`- Conflicts: ${data.scanIssues.conflicts}`);
  lines.push('');

  lines.push('## Diagnostics');
  lines.push('');
  lines.push(`- Violations: ${data.diagnostics.violations}`);
  lines.push(`- Unknown: ${data.diagnostics.unknown}`);
  lines.push('');

  return `${lines.join('\n')}`;
}