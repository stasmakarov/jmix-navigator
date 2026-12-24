import type { ThingFinderSearchResult } from '@jmix-navigator/core';

export function formatTermsText(result: ThingFinderSearchResult): string {
  const lines: string[] = [];
  lines.push('# Business term search');
  lines.push('');
  lines.push(`**Query:** \`${result.query}\``);
  lines.push(`**Hits:** ${result.hits.length}${result.truncated ? ' (truncated)' : ''}`);
  lines.push('');

  if (result.hits.length === 0) {
    lines.push('_No matches._');
    lines.push('');
    return lines.join('\n');
  }

  lines.push('| Score | Kind | Label | Matched in |');
  lines.push('|-------|------|-------|------------|');
  for (const hit of result.hits) {
    const matched = hit.matchedIn.join(', ');
    lines.push(
      `| ${hit.score.toFixed(2)} | ${hit.kind} | ${hit.label} | ${matched} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}