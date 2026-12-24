import type { GroupedEntityGraph } from '@jmix-navigator/core';

export function formatGroupedEntityGraphText(graph: GroupedEntityGraph): string {
  const lines: string[] = [];
  lines.push('# Grouped entity graph');
  lines.push('');
  lines.push(
    `**Stats:** ${graph.stats.nodeCount} nodes, ${graph.stats.edgeCount} edges, ${graph.stats.moduleCount} modules (depth ${graph.stats.depth})${graph.truncated ? ' — truncated' : ''}`,
  );
  lines.push('');

  for (const group of graph.moduleGroups) {
    lines.push(`## ${group.moduleName}`);
    for (const node of group.nodes) {
      lines.push(`- \`${node.id}\` — ${node.label}`);
    }
    lines.push('');
  }

  if (graph.edges.length > 0) {
    lines.push('## Relations');
    for (const edge of graph.edges) {
      const cross = edge.crossModule ? ' (cross-module)' : '';
      lines.push(`- \`${edge.from}\` → \`${edge.to}\` (${edge.relation})${cross}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}