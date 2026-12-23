import type {
  ArchitectureBpFinding,
  ArchitectureDiagnosticsResult,
  RoleMenuCheckFinding,
} from '@jmix-navigator/core';

import type { RestructuringPlanData } from './build-restructuring-plan.js';

export interface ArchCheckSummary {
  activeCount: number;
  suppressedCount: number;
  errors: number;
  warnings: number;
  info: number;
  roleMenuViolations: number;
  roleMenuUnknown: number;
}

export function summarizeArchCheck(
  architecture: ArchitectureDiagnosticsResult,
  roleMenu: RoleMenuCheckFinding[],
): ArchCheckSummary {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  for (const f of architecture.findings) {
    if (f.severity === 'error') {
      errors += 1;
    } else if (f.severity === 'warning') {
      warnings += 1;
    } else {
      info += 1;
    }
  }
  const roleMenuViolations = roleMenu.filter((r) => r.status === 'violation').length;
  const roleMenuUnknown = roleMenu.filter((r) => r.status === 'unknown').length;
  return {
    activeCount: architecture.findings.length,
    suppressedCount: architecture.suppressed.length,
    errors,
    warnings,
    info,
    roleMenuViolations,
    roleMenuUnknown,
  };
}

function formatEvidence(findings: ArchitectureBpFinding[]): string {
  const lines: string[] = [];
  const sorted = [...findings].sort(
    (a, b) =>
      a.ruleId.localeCompare(b.ruleId) ||
      (a.evidence[0]?.file ?? '').localeCompare(b.evidence[0]?.file ?? '') ||
      (a.evidence[0]?.line ?? 0) - (b.evidence[0]?.line ?? 0),
  );
  for (const f of sorted) {
    const loc = f.evidence[0] ? `${f.evidence[0].file}:${f.evidence[0].line}` : '—';
    lines.push(`- **${f.ruleId}** (${f.severity}) ${f.message} — \`${loc}\``);
    if (f.suggestedNextStep) {
      lines.push(`  - Next: ${f.suggestedNextStep}`);
    }
  }
  return lines.join('\n');
}

function formatRoleMenu(findings: RoleMenuCheckFinding[]): string {
  const sorted = [...findings].sort(
    (a, b) => a.viewId.localeCompare(b.viewId) || a.file.localeCompare(b.file) || a.line - b.line,
  );
  const lines = sorted.map(
    (f) =>
      `- **${f.kind}** (${f.status}) view \`${f.viewId}\` — \`${f.file}:${f.line}\` — ${f.message}`,
  );
  return lines.length > 0 ? lines.join('\n') : '_No role/menu findings._';
}

export function formatArchCheckMarkdown(
  architecture: ArchitectureDiagnosticsResult,
  roleMenu: RoleMenuCheckFinding[],
  includeSuppressed: boolean,
): string {
  const summary = summarizeArchCheck(architecture, roleMenu);
  const parts = [
    '# Architecture check',
    '',
    '## Summary',
    `- Active BP findings: **${summary.activeCount}** (error ${summary.errors}, warning ${summary.warnings}, info ${summary.info})`,
    `- Suppressed BP findings: **${summary.suppressedCount}**`,
    `- Role/menu: **${summary.roleMenuViolations}** violation(s), **${summary.roleMenuUnknown}** unknown`,
    '',
    '## Active BP-01…BP-10 findings',
    formatEvidence(architecture.findings) || '_None._',
    '',
    '## Role / menu checks',
    formatRoleMenu(roleMenu),
  ];

  if (includeSuppressed && architecture.suppressed.length > 0) {
    parts.push('', '## Suppressed BP findings', formatEvidence(architecture.suppressed));
  }

  parts.push('');
  return parts.join('\n');
}

export function formatArchCheckText(
  architecture: ArchitectureDiagnosticsResult,
  roleMenu: RoleMenuCheckFinding[],
): string {
  const summary = summarizeArchCheck(architecture, roleMenu);
  const lines = [
    `Architecture: ${summary.activeCount} active, ${summary.suppressedCount} suppressed (${summary.errors} errors)`,
    `Role/menu: ${summary.roleMenuViolations} violations, ${summary.roleMenuUnknown} unknown`,
  ];
  for (const f of architecture.findings) {
    const loc = f.evidence[0] ? `${f.evidence[0].file}:${f.evidence[0].line}` : '';
    lines.push(`${f.ruleId} [${f.severity}] ${f.message} ${loc}`.trim());
  }
  for (const r of roleMenu) {
    lines.push(`${r.kind} [${r.status}] ${r.viewId} ${r.file}:${r.line}`);
  }
  return `${lines.join('\n')}\n`;
}

export function formatRestructuringPlanMarkdown(plan: RestructuringPlanData): string {
  const lines: string[] = [
    '# Restructuring plan (read-only)',
    '',
    `Steps: **${plan.summary.stepCount}** · BP findings **${plan.summary.architectureFindings}** · module map **${plan.summary.moduleMapFindings}**`,
    '',
  ];

  for (const phase of plan.phases) {
    lines.push(`## Phase ${phase.phase}. ${phase.title}`, '');
    if (phase.steps.length === 0) {
      lines.push('_No steps in this phase._', '');
      continue;
    }
    for (const step of phase.steps) {
      lines.push(`### ${step.title}`, '', step.detail, '');
      if (step.evidence.length > 0) {
        lines.push('Evidence:');
        for (const ev of step.evidence) {
          lines.push(`- \`${ev.file}:${ev.line}\``);
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}