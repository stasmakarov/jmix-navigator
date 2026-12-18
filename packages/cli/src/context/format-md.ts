import type { EntityContextTargetMatch } from '@jmix-navigator/core';

export function formatContextAmbiguousMarkdown(
  subject: string,
  target: string,
  matches: EntityContextTargetMatch[],
): string {
  const lines: string[] = [
    `# Ambiguous ${subject} context`,
    '',
    `Target \`${target}\` matched ${matches.length} entities:`,
    '',
  ];
  for (const m of matches) {
    const loc = `${m.provenance.file}:${m.provenance.line}`;
    lines.push(`- \`${m.nodeId}\` — \`${loc}\` (\`${m.fqn}\`)`);
  }
  lines.push('');
  return lines.join('\n');
}