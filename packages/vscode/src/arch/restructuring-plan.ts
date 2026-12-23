import {
  type ArchitectureDiagnosticsResult,
  type ModuleMapModule,
  type ModuleMapResult,
  type OwnershipIndex,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface RestructuringPlanInput {
  scan: ProjectScanResult;
  moduleMap: ModuleMapResult;
  ownership?: OwnershipIndex;
  architecture?: ArchitectureDiagnosticsResult;
}

function formatModuleRow(mod: ModuleMapModule): string {
  return `| \`${mod.name}\` | ${mod.role} | \`${mod.directory}\` | \`${mod.projectPath}\` |`;
}

function candidateMoves(ownership: OwnershipIndex | undefined): string {
  if (!ownership) {
    return '_Load `jmix-navigator.yml` to compute ownership-driven candidate moves._';
  }
  const lines: string[] = [];
  if (ownership.ambiguous.length > 0) {
    lines.push('### Ambiguous context ownership');
    for (const a of ownership.ambiguous.slice(0, 40)) {
      lines.push(
        `- \`${a.node.kind}\` ${a.node.nodeId}: ${a.message} (${a.node.path ?? 'no path'})`,
      );
    }
    if (ownership.ambiguous.length > 40) {
      lines.push(`- … and ${ownership.ambiguous.length - 40} more`);
    }
  }
  if (ownership.unassigned.length > 0) {
    lines.push('', '### Unassigned nodes (no arch module/context)');
    for (const u of ownership.unassigned.slice(0, 30)) {
      lines.push(`- \`${u.kind}\` ${u.nodeId} — \`${u.path ?? 'unknown path'}\``);
    }
    if (ownership.unassigned.length > 30) {
      lines.push(`- … and ${ownership.unassigned.length - 30} more`);
    }
  }
  if (ownership.common.length > 0) {
    lines.push('', '### Marked common/kernel packages');
    for (const c of ownership.common.slice(0, 20)) {
      lines.push(`- ${c.nodeId} (\`${c.packageName ?? '?'}\`)`);
    }
  }
  if (lines.length === 0) {
    return 'No ownership ambiguities or unassigned nodes detected for the current config.';
  }
  return lines.join('\n');
}

function architectureSection(architecture?: ArchitectureDiagnosticsResult): string {
  if (!architecture) {
    return 'Architecture checks were not run (missing `jmix-navigator.yml`).';
  }
  if (architecture.findings.length === 0) {
    return 'No BP violations reported for enabled rules.';
  }
  const lines = ['| Rule | Severity | Message | Evidence |', '| --- | --- | --- | --- |'];
  for (const f of architecture.findings.slice(0, 50)) {
    const ev = f.evidence.map((e) => `\`${e.file}:${e.line}\``).join(', ');
    lines.push(`| ${f.ruleId} | ${f.severity} | ${f.message.replace(/\|/g, '\\|')} | ${ev} |`);
  }
  if (architecture.findings.length > 50) {
    lines.push(`| … | | ${architecture.findings.length - 50} more findings | |`);
  }
  return lines.join('\n');
}

function targetLayoutHints(modules: ModuleMapModule[]): string {
  const roles = new Set(modules.map((m) => m.role));
  const lines = [
    'Suggested target layout follows BEST-PRACTICES core / flowui / integration / starter split.',
    'This plan does **not** apply Gradle or package moves automatically.',
  ];
  if (roles.has('unknown') || roles.size <= 1) {
    lines.push(
      '',
      '- Current scan shows a single-module or unknown-role layout — consider drafting `jmix-navigator.yml` and splitting UI dependencies before moving sources.',
    );
  }
  lines.push(
    '',
    '### Identity preserved during moves',
    '- Keep entity name, view id, role code, Liquibase logical path + author + id, and table names unless a dedicated migration is planned.',
    '- Java packages and message groups may require follow-up refactors beyond file moves.',
  );
  return lines.join('\n');
}

export function formatRestructuringPlanMarkdown(input: RestructuringPlanInput): string {
  const { moduleMap, scan, ownership, architecture } = input;
  const modules = [...moduleMap.modules].sort((a, b) => a.name.localeCompare(b.name));
  const moduleTable = [
    '| Gradle module | Role | Directory | Gradle path |',
    '| --- | --- | --- | --- |',
    ...modules.map(formatModuleRow),
  ].join('\n');

  return `# Jmix restructuring plan (read-only)

Generated from module map, architecture diagnostics, and ownership index. **No code or Gradle files are modified.**

## Current structure

${moduleTable}

Gradle projects: ${scan.modules.length}; entities: ${scan.entities.length}; views: ${scan.views.length}.

## Target layout (guidance)

${targetLayoutHints(modules)}

## Candidate moves & ownership

${candidateMoves(ownership)}

## Open architecture findings

${architectureSection(architecture)}

## Tests & checkpoints

- Re-run **Jmix: Refresh** and BP diagnostics after each move batch.
- Run application smoke tests per module boundary (bootRun with selected profiles).
- Verify Liquibase includes and message bundle paths still resolve.

## Unknown / manual decisions

- Runtime-effective view id winners and merged menus are not resolved statically.
- DI graphs and reflection-based wiring may stay partial; confirm in integration tests.
`;
}