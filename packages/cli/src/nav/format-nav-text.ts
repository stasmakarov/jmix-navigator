import type { UiNavigationMap } from '@jmix-navigator/core';

export function formatNavSummaryText(map: UiNavigationMap): string {
  const lines: string[] = [];
  lines.push('# UI navigation map');
  lines.push('');
  lines.push(`**Edges:** ${map.edges.length}`);
  lines.push(`**Unreachable view candidates:** ${map.unreachableViewCandidates.length}`);
  lines.push('');

  if (map.edges.length === 0) {
    lines.push('_No navigation edges._');
    lines.push('');
    return lines.join('\n');
  }

  lines.push('| Kind | From | To | Confidence |');
  lines.push('|------|------|-----|------------|');
  for (const edge of map.edges) {
    const to = edge.toViewId ?? '—';
    lines.push(
      `| ${edge.kind} | \`${edge.fromViewId}\` | \`${to}\` | ${edge.confidence} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}