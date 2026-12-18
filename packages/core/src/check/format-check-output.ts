import type { DiagnosticFinding, ScanConflict, ScanGap, UnresolvedReference } from '../model/issues.js';
import type { Provenance } from '../model/provenance.js';

import type { CheckData } from './build-check-data.js';

function formatProvenanceSuffix(provenance?: Provenance, fallbackPath?: string): string {
  if (provenance?.file) {
    return ` (${provenance.file}:${provenance.line})`;
  }
  if (fallbackPath) {
    return ` (${fallbackPath})`;
  }
  return '';
}

function formatGapLine(gap: ScanGap): string {
  return `[${gap.kind}] ${gap.message}${formatProvenanceSuffix(gap.provenance, gap.path)}`;
}

function formatUnresolvedLine(ref: UnresolvedReference): string {
  return `[${ref.kind}] ${ref.message}${formatProvenanceSuffix(ref.provenance, ref.fromPath)}`;
}

function formatConflictLine(conflict: ScanConflict): string {
  return `[${conflict.kind}] ${conflict.message}${formatProvenanceSuffix(conflict.provenance)}`;
}

function formatDiagnosticLine(finding: DiagnosticFinding): string {
  return `[${finding.severity}] ${finding.ruleId}: ${finding.message}${formatProvenanceSuffix(finding.provenance)}`;
}

function appendSection(lines: string[], title: string, items: string[]): void {
  if (items.length === 0) {
    lines.push(`## ${title}`);
    lines.push('');
    lines.push('_None._');
    lines.push('');
    return;
  }
  lines.push(`## ${title}`);
  lines.push('');
  for (const line of items) {
    lines.push(`- ${line}`);
  }
  lines.push('');
}

export function formatCheckMarkdown(data: CheckData, includeScanIssues: boolean): string {
  const lines: string[] = ['# Jmix Navigator check', ''];

  if (data.rulesRequested) {
    lines.push(`**Rules:** ${data.rulesRequested.join(', ')}`);
  } else {
    lines.push('**Rules:** all');
  }
  lines.push('');

  appendSection(
    lines,
    'Violations',
    data.diagnostics.violations.map(formatDiagnosticLine),
  );
  appendSection(lines, 'Unknown', data.diagnostics.unknown.map(formatDiagnosticLine));

  if (includeScanIssues) {
    appendSection(lines, 'Gaps', data.scanIssues.gaps.map(formatGapLine));
    appendSection(lines, 'Unresolved', data.scanIssues.unresolved.map(formatUnresolvedLine));
    appendSection(lines, 'Conflicts', data.scanIssues.conflicts.map(formatConflictLine));
  }

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

export function formatCheckText(data: CheckData, includeScanIssues: boolean): string {
  const lines: string[] = [];

  if (data.rulesRequested) {
    lines.push(`Rules: ${data.rulesRequested.join(', ')}`);
  } else {
    lines.push('Rules: all');
  }
  lines.push('');

  const writeBlock = (title: string, formatted: string[]) => {
    lines.push(`${title}:`);
    if (formatted.length === 0) {
      lines.push('  (none)');
    } else {
      for (const row of formatted) {
        lines.push(`  ${row}`);
      }
    }
    lines.push('');
  };

  writeBlock('Violations', data.diagnostics.violations.map(formatDiagnosticLine));
  writeBlock('Unknown', data.diagnostics.unknown.map(formatDiagnosticLine));

  if (includeScanIssues) {
    writeBlock('Gaps', data.scanIssues.gaps.map(formatGapLine));
    writeBlock('Unresolved', data.scanIssues.unresolved.map(formatUnresolvedLine));
    writeBlock('Conflicts', data.scanIssues.conflicts.map(formatConflictLine));
  }

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}