import type { FindNodesResult } from '@jmix-navigator/core';

export function formatFindMarkdown(data: FindNodesResult): string {
  const lines: string[] = [];
  lines.push('# Jmix Navigator find');
  lines.push('');
  lines.push(`**Query:** \`${data.query}\`  `);
  lines.push(`**Matches:** ${data.matchCount}${data.truncated ? ' (truncated)' : ''}`);
  lines.push('');

  if (data.matches.length === 0) {
    lines.push('_No matches._');
    lines.push('');
    return lines.join('\n');
  }

  for (const match of data.matches) {
    const { file, line, confidence } = match.provenance;
    const resolutionNote =
      match.resolution === 'ambiguous' ? ' · resolution ambiguous' : '';
    lines.push(
      `- \`${match.nodeId}\` — **${match.label}** (\`${file}:${line}\`, ${confidence})${resolutionNote}`,
    );
  }
  lines.push('');
  return lines.join('\n');
}