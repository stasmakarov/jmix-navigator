export interface ContextAmbiguousMatch {
  nodeId: string;
  provenance: { file: string; line: number };
  detail?: string;
}

export function formatContextAmbiguousMarkdown(
  subject: string,
  target: string,
  matches: ContextAmbiguousMatch[],
): string {
  const noun = subject === 'entity' ? 'entities' : 'views';
  const lines: string[] = [
    `# Ambiguous ${subject} context`,
    '',
    `Target \`${target}\` matched ${matches.length} ${noun}:`,
    '',
  ];
  for (const m of matches) {
    const loc = `${m.provenance.file}:${m.provenance.line}`;
    const suffix = m.detail ? ` (\`${m.detail}\`)` : '';
    lines.push(`- \`${m.nodeId}\` — \`${loc}\`${suffix}`);
  }
  lines.push('');
  return lines.join('\n');
}