import type {
  BuildMapEntry,
  ModuleConflict,
  ModuleFinding,
  ModuleFindingKind,
  ModuleMapModule,
  ModuleMapResult,
} from '@jmix-navigator/core';

const BOUNDARY_FINDING_KINDS: ModuleFindingKind[] = [
  'core-imports-flowui',
  'mismatched-bom-version',
  'mismatched-jmix-plugin-version',
];

function moduleLabel(modules: ModuleMapModule[], moduleId: string): string {
  const mod = modules.find((m) => m.id === moduleId);
  return mod?.name ?? moduleId;
}

function formatBuildRow(build: BuildMapEntry): string {
  const dir = build.dir === '.' ? '`.`' : `\`${build.dir}\``;
  const bom = build.bomVersion ?? '—';
  const plugin = build.jmixPluginVersion ?? '—';
  return `| \`${build.id}\` | ${dir} | ${bom} | ${plugin} |`;
}

function formatEvidenceRef(file: string, line: number): string {
  return line > 0 ? `\`${file}:${line}\`` : `\`${file}\``;
}

export function formatModuleMapMarkdown(
  map: ModuleMapResult,
  mermaid: string,
): string {
  const lines: string[] = ['# Jmix module map', ''];

  lines.push('## Coupling diagram (Mermaid)', '');
  lines.push('```mermaid');
  lines.push(mermaid.trimEnd());
  lines.push('```');
  lines.push('');

  lines.push(`## Builds (${map.builds.length})`, '');
  lines.push('| Build | Dir | BOM | Jmix plugin |');
  lines.push('| --- | --- | --- | --- |');
  const buildsSorted = [...map.builds].sort((a, b) => a.id.localeCompare(b.id));
  if (buildsSorted.length === 0) {
    lines.push('| _none_ | | | |');
  } else {
    for (const build of buildsSorted) {
      lines.push(formatBuildRow(build));
    }
  }
  lines.push('');

  const modulesSorted = [...map.modules].sort((a, b) => a.name.localeCompare(b.name));
  lines.push(`## Modules (${modulesSorted.length})`, '');
  lines.push('| Module | Role | Build | Entities | Views | Services | Liquibase |');
  lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: |');
  if (modulesSorted.length === 0) {
    lines.push('| _none_ | | | | | | |');
  } else {
    for (const mod of modulesSorted) {
      lines.push(
        `| **${mod.name}** | ${mod.role} | \`${mod.buildId}\` | ${mod.sizes.entities} | ${mod.sizes.views} | ${mod.sizes.services} | ${mod.sizes.liquibase} |`,
      );
    }
  }
  lines.push('');

  const conflictsSorted = [...map.conflicts].sort(
    (a, b) =>
      a.appModuleId.localeCompare(b.appModuleId) ||
      a.kind.localeCompare(b.kind) ||
      a.symbol.localeCompare(b.symbol),
  );
  lines.push(`## Conflicts — ambiguous, no winner (${conflictsSorted.length})`, '');
  if (conflictsSorted.length === 0) {
    lines.push('_None._');
  } else {
    lines.push('| App module | Kind | Symbol | Candidates |');
    lines.push('| --- | --- | --- | --- |');
    for (const conflict of conflictsSorted) {
      lines.push(formatConflictRow(conflict, map.modules));
    }
  }
  lines.push('');

  const findings = map.findings
    .filter((f) => BOUNDARY_FINDING_KINDS.includes(f.kind))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.message.localeCompare(b.message));
  lines.push(`## Boundary findings (${findings.length})`, '');
  if (findings.length === 0) {
    lines.push('_None._');
  } else {
    lines.push('| Kind | Message | Evidence |');
    lines.push('| --- | --- | --- |');
    for (const finding of findings) {
      lines.push(formatFindingRow(finding));
    }
  }
  lines.push('');

  return `${lines.join('\n')}\n`;
}

function formatConflictRow(
  conflict: ModuleConflict,
  modules: ModuleMapModule[],
): string {
  const app = moduleLabel(modules, conflict.appModuleId);
  const candidates = conflict.candidates
    .map((c) => moduleLabel(modules, c.moduleId))
    .sort()
    .join(', ');
  return `| ${app} | ${conflict.kind} | \`${conflict.symbol}\` | ${candidates} |`;
}

function formatFindingRow(finding: ModuleFinding): string {
  const evidence = finding.evidence
    .map((e) => formatEvidenceRef(e.file, e.line))
    .join('; ');
  return `| ${finding.kind} | ${finding.message} | ${evidence || '—'} |`;
}