import type { ProjectScanResult } from '../model/index.js';
import type {
  DiagnosticFinding,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
} from '../model/issues.js';
import type { Provenance } from '../model/provenance.js';

const ISSUE_LINE_CAP = 20;

export function formatScanSummary(result: ProjectScanResult, durationMs: number): string {
  const lines: string[] = [];

  lines.push(`Project: ${result.workspaceRoot}`);
  lines.push(`Schema version: ${result.schemaVersion}`);
  lines.push(`Jmix detected: ${result.jmix.isJmixProject ? 'yes' : 'no'}`);
  if (result.jmix.jmixVersion) {
    lines.push(`Jmix version: ${result.jmix.jmixVersion}`);
  }
  lines.push(`Scan duration: ${Math.round(durationMs)} ms`);
  lines.push('');

  lines.push('Gradle modules:');
  for (const mod of result.modules) {
    const javaCount = mod.discoveredFiles.javaFiles.length;
    const xmlCount = mod.discoveredFiles.xmlResources.length;
    const viewXmlCount = mod.discoveredFiles.viewXmlFiles.length;
    const lbCount = mod.discoveredFiles.liquibaseFiles.length;
    const msgCount = mod.discoveredFiles.messageBundles.length;
    const menuCount = mod.discoveredFiles.menuXmlFiles.length;
    lines.push(
      `  - ${mod.name} (${mod.directory}) — Java: ${javaCount}, XML: ${xmlCount} (views: ${viewXmlCount}, liquibase: ${lbCount}, menu: ${menuCount}), messages: ${msgCount}`,
    );
  }
  lines.push('');

  const jpaEntities = result.entities.filter(
    (e) => !e.isDtoEntity && !e.isMappedSuperclass && !e.isEmbeddable,
  );
  const dtoEntities = result.entities.filter((e) => e.isDtoEntity);
  const mappedSuperclasses = result.entities.filter((e) => e.isMappedSuperclass);
  const embeddables = result.entities.filter((e) => e.isEmbeddable);

  lines.push('Facts:');
  lines.push(
    `  Entities: ${result.entities.length} (JPA: ${jpaEntities.length}, DTO: ${dtoEntities.length}, Embeddable: ${embeddables.length}, MappedSuperclass: ${mappedSuperclasses.length})`,
  );
  lines.push(`  Attributes: ${result.attributes.length}`);
  lines.push(`  Relations: ${result.relations.length}`);
  lines.push(`  Enums: ${result.enums.length}`);
  lines.push(`  Views: ${result.views.length}`);
  lines.push(`  View data containers: ${result.viewDataContainers.length}`);
  const resourceRoles = result.roles.filter((r) => r.roleKind === 'resource').length;
  const rowRoles = result.roles.filter((r) => r.roleKind === 'row-level').length;
  lines.push(`  Roles: ${result.roles.length} (resource: ${resourceRoles}, row-level: ${rowRoles})`);
  lines.push(`  Liquibase: ${result.liquibaseChangelogs.length} changelogs, ${result.liquibaseChangesets.length} changesets, ${result.liquibaseOperations.length} operations`);
  lines.push(`  Messages: ${result.messageBundles.length} bundles, ${result.messageEntries.length} entries`);
  lines.push(`  Menu: ${result.menus.length} configs, ${result.menuItems.length} items`);
  lines.push('');

  const violations = result.diagnostics.filter((d) => d.status === 'violation');
  const diagUnknown = result.diagnostics.filter((d) => d.status === 'unknown');

  lines.push('Scan issues:');
  lines.push(`  Gaps: ${result.gaps.length}`);
  lines.push(`  Unresolved: ${result.unresolved.length}`);
  lines.push(`  Conflicts: ${result.conflicts.length}`);
  lines.push('');
  lines.push('Consistency diagnostics:');
  lines.push(`  Total: ${result.diagnostics.length} (violations: ${violations.length}, unknown: ${diagUnknown.length})`);
  lines.push('');

  appendIssueSection(lines, 'Gaps', result.gaps, formatGapLine);
  appendIssueSection(lines, 'Unresolved', result.unresolved, formatUnresolvedLine);
  appendIssueSection(lines, 'Conflicts', result.conflicts, formatConflictLine);
  appendIssueSection(lines, 'Diagnostics (violations)', violations, formatDiagnosticLine);

  return lines.join('\n').replace(/\n+$/, '') + '\n';
}

type IssueFormatter<T> = (item: T) => string;

function appendIssueSection<T>(
  lines: string[],
  title: string,
  items: T[],
  format: IssueFormatter<T>,
): void {
  if (items.length === 0) {
    return;
  }
  lines.push(`${title}:`);
  const shown = items.slice(0, ISSUE_LINE_CAP);
  for (const item of shown) {
    lines.push(`  ${format(item)}`);
  }
  const remaining = items.length - shown.length;
  if (remaining > 0) {
    lines.push(`  ... and ${remaining} more`);
  }
  lines.push('');
}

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