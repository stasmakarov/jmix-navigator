import type { ProjectScanResult } from '@jmix-navigator/core';

import { buildEntityCardModel } from '../entity-card/build-entity-card-model.js';
import type {
  EntityCardDiagnosticRow,
  EntityCardModel,
  EntityCardScanIssueRow,
  ProvenanceRef,
} from '../entity-card/types.js';
import {
  applyExportHygiene,
  filterEntityCardModelForExport,
} from './apply-context-hygiene.js';
import { loadCursorIgnoreRules } from './cursorignore.js';
import { formatProvenance } from './provenance-format.js';

export interface FormatEntityContextOptions {
  workspaceRoot?: string;
}

function formatProvRef(p?: ProvenanceRef): string {
  if (!p) {
    return '';
  }
  return formatProvenance(p);
}

function kindLabel(kind: EntityCardModel['header']['kind']): string {
  switch (kind) {
    case 'Embeddable':
      return 'Embeddable entity';
    case 'DTO':
      return 'DTO entity';
    case 'MappedSuperclass':
      return 'MappedSuperclass';
    default:
      return 'JPA entity';
  }
}

function appendDiagnosticRows(
  lines: string[],
  title: string,
  rows: EntityCardDiagnosticRow[],
): void {
  if (rows.length === 0) {
    return;
  }
  lines.push(`### ${title}`);
  lines.push('');
  for (const r of rows) {
    const prov = r.provenance ? ` — ${formatProvRef(r.provenance)}` : '';
    const rule = r.ruleId ? `**${r.ruleId}:** ` : '';
    lines.push(`- ${rule}**${r.subject}:** ${r.message}${prov}`);
  }
  lines.push('');
}

function appendScanRows(
  lines: string[],
  title: string,
  rows: EntityCardScanIssueRow[],
): void {
  if (rows.length === 0) {
    return;
  }
  lines.push(`### ${title}`);
  lines.push('');
  for (const r of rows) {
    const prov = r.provenance ? ` — ${formatProvRef(r.provenance)}` : '';
    const sym = r.symbol ? ` (\`${r.symbol}\`)` : '';
    lines.push(`- **${r.kind}:** ${r.message}${sym}${prov}`);
  }
  lines.push('');
}

export function formatEntityContextFromModel(model: EntityCardModel): string {
  const lines: string[] = [];
  const h = model.header;

  lines.push(`# ${h.displayName}`);
  lines.push('');
  lines.push(`schemaVersion: ${model.schemaVersion}`);
  lines.push('');
  lines.push(`- **FQN:** \`${h.fqn}\``);
  lines.push(`- **Kind:** ${kindLabel(h.kind)} (${h.kind})`);
  if (h.moduleName) {
    lines.push(`- **Module:** ${h.moduleName}`);
  }
  if (h.tableName) {
    lines.push(`- **Table:** \`${h.tableName}\``);
  }
  if (h.superclassFqn) {
    lines.push(`- **Superclass:** \`${h.superclassFqn}\``);
  }
  lines.push(`- **Source:** ${formatProvRef(h.provenance)}`);
  lines.push(`- **File:** \`${h.javaFile}\``);
  lines.push('');

  lines.push('## Attributes & columns');
  lines.push('');
  if (model.attributes.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const attr of model.attributes) {
      const col = attr.columnName ? ` column \`${attr.columnName}\`` : '';
      const flags = attr.flags.length > 0 ? ` ${attr.flags.join(' ')}` : '';
      const nullStr = attr.nullable ? ' nullable' : ' not-null';
      lines.push(
        `- **${attr.name}:** \`${attr.javaType}\`${flags}${nullStr}${col} — ${formatProvRef(attr.provenance)}`,
      );
    }
  }
  lines.push('');

  lines.push('## Relations');
  lines.push('');
  if (model.relations.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const rel of model.relations) {
      const extras: string[] = [rel.kind];
      if (rel.mappedBy) {
        extras.push(`mappedBy=${rel.mappedBy}`);
      }
      if (rel.joinColumn) {
        extras.push(`joinColumn=${rel.joinColumn}`);
      }
      if (rel.fetch) {
        extras.push(`fetch=${rel.fetch}`);
      }
      if (rel.composition) {
        extras.push('composition');
      }
      lines.push(
        `- **${rel.name}** → \`${rel.target}\` (${extras.join(', ')}) — ${formatProvRef(rel.provenance)}`,
      );
    }
  }
  lines.push('');

  lines.push('## Roles & security policies');
  lines.push('');
  if (model.roles.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const role of model.roles) {
      lines.push(`### ${role.code} (${role.roleKind})`);
      lines.push(`- **Role FQN:** \`${role.fqn}\``);
      lines.push(`- **Declared at:** ${formatProvRef(role.provenance)}`);
      for (const p of role.policies) {
        lines.push(
          `- **${p.level}:** ${p.summary} — ${formatProvRef(p.provenance)}`,
        );
      }
      lines.push('');
    }
  }

  lines.push('## Translations (messages)');
  lines.push('');
  if (model.translations.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const loc of model.translations) {
      lines.push(`### Locale: ${loc.locale}`);
      for (const entry of loc.entries) {
        const missing = entry.missingKey ? ' _(missing key)_' : '';
        const val = entry.value ? entry.value : '_(empty)_';
        lines.push(
          `- \`${entry.key}\` = ${val}${missing} — ${formatProvRef(entry.provenance)}`,
        );
      }
      lines.push('');
    }
  }

  lines.push('## Where it lives');
  lines.push('');
  lines.push('### Views');
  if (model.whereItLives.views.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const v of model.whereItLives.views) {
      lines.push(`- **${v.viewId}**`);
      if (v.route) {
        lines.push(`  - Route: \`${v.route}\``);
      }
      if (v.dataContainers.length > 0) {
        lines.push(`  - Data containers: ${v.dataContainers.join(', ')}`);
      }
      if (v.controllerFile && v.controllerProvenance) {
        lines.push(
          `  - Controller: ${formatProvRef(v.controllerProvenance)} (\`${v.controllerFile}\`)`,
        );
      }
      if (v.descriptorFile && v.descriptorProvenance) {
        lines.push(
          `  - Descriptor: ${formatProvRef(v.descriptorProvenance)} (\`${v.descriptorFile}\`)`,
        );
      }
    }
  }
  lines.push('');
  lines.push('### Liquibase');
  if (model.whereItLives.liquibase.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const lb of model.whereItLives.liquibase) {
      lines.push(
        `- **${lb.changesetLabel}** ${lb.operationKind}${lb.tableName ? ` \`${lb.tableName}\`` : ''} — ${formatProvRef(lb.provenance)} (\`${lb.changelogFile}\`)`,
      );
    }
  }
  lines.push('');
  lines.push('### Menu');
  if (model.whereItLives.menuItems.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const m of model.whereItLives.menuItems) {
      const view = m.viewId ? ` → ${m.viewId}` : '';
      lines.push(
        `- **${m.title}** (${m.itemId})${view} — ${formatProvRef(m.provenance)}`,
      );
    }
  }
  lines.push('');
  lines.push(`### Java source: \`${h.javaFile}\` — ${formatProvRef(h.provenance)}`);
  lines.push('');

  const d = model.diagnostics;
  const hasDiag =
    d.violations.length > 0 ||
    d.unknown.length > 0 ||
    d.parseErrors.length > 0 ||
    d.otherGaps.length > 0 ||
    d.unresolved.length > 0 ||
    d.conflicts.length > 0;

  if (hasDiag) {
    lines.push('## Diagnostics & honesty');
    lines.push('');
    appendDiagnosticRows(lines, 'Consistency violations', d.violations);
    appendDiagnosticRows(lines, 'Unknown / unverified', d.unknown);
    appendScanRows(lines, 'Scan gaps (parse errors)', d.parseErrors);
    appendScanRows(lines, 'Scan gaps (other)', d.otherGaps);
    appendScanRows(lines, 'Unresolved references', d.unresolved);
    appendScanRows(lines, 'Conflicts', d.conflicts);
  }

  lines.push('---');
  lines.push(
    '_Generated by Jmix Navigator. Provenance uses repo-relative paths and 1-based lines; confidence is explicit, derived, or heuristic._',
  );

  return lines.join('\n');
}

export function formatEntityContextMarkdown(
  result: ProjectScanResult,
  entityId: string,
  options?: FormatEntityContextOptions,
): string {
  const built = buildEntityCardModel(result, entityId);
  if (!built) {
    return `# Entity not found\n\nNo entity with id \`${entityId}\` in the current scan.\n`;
  }

  let model = built;
  let excludedPathCount = 0;

  if (options?.workspaceRoot) {
    const rules = loadCursorIgnoreRules(options.workspaceRoot);
    if (rules) {
      const filtered = filterEntityCardModelForExport(model, rules);
      model = filtered.model;
      excludedPathCount = filtered.excludedPathCount;
    }
  }

  let md = formatEntityContextFromModel(model);
  if (excludedPathCount > 0) {
    md += `\n\n_Excluded ${excludedPathCount} file(s) by .cursorignore._\n`;
  }
  return applyExportHygiene(md);
}