import type { FocusGraph } from '@jmix-navigator/core';

export function formatFocusGraphText(graph: FocusGraph): string {
  const lines: string[] = [];
  lines.push('# Focus graph');
  lines.push('');
  lines.push(`**Center:** \`${graph.centerId}\``);
  lines.push(`**Nodes:** ${graph.nodes.length} · **Edges:** ${graph.edges.length}`);
  if (graph.truncated) {
    lines.push('');
    lines.push('_Graph truncated to caps._');
  }
  lines.push('');

  if (graph.nodes.length === 0) {
    lines.push('_No nodes._');
    lines.push('');
    return lines.join('\n');
  }

  lines.push('## Nodes');
  for (const node of graph.nodes) {
    const mod = node.module ? ` · ${node.module}` : '';
    lines.push(`- \`${node.id}\` — ${node.label} (${node.kind})${mod}`);
  }
  lines.push('');

  if (graph.edges.length > 0) {
    lines.push('## Edges');
    for (const edge of graph.edges) {
      const dir = edge.directed ? '→' : '—';
      lines.push(`- \`${edge.source}\` ${dir} \`${edge.target}\` (${edge.relation})`);
    }
    lines.push('');
  }

  return lines.join('\n');
}