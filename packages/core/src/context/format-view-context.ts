import type { ProjectScanResult } from '../model/index.js';

import { buildViewContextModel } from './build-view-context-model.js';
import type {
  EntityCardDiagnosticRow,
  EntityCardScanIssueRow,
  ProvenanceRef,
} from './entity-card-types.js';
import { prepareViewContextForExport } from './apply-context-hygiene.js';
import { formatProvenance } from './provenance-format.js';
import type { ViewContextModel, ViewPolicyGrantKind } from './view-context-types.js';

export interface FormatViewContextOptions {
  workspaceRoot?: string;
}

function formatProvRef(p?: ProvenanceRef): string {
  if (!p) {
    return '';
  }
  return formatProvenance(p);
}

function grantKindLabel(kind: ViewPolicyGrantKind): string {
  switch (kind) {
    case 'wildcard':
      return 'wildcard grant';
    case 'inherited':
      return 'inherited grant';
    default:
      return 'explicit grant';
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

export function formatViewContextFromModel(model: ViewContextModel): string {
  const lines: string[] = [];
  const h = model.header;

  lines.push(`# View ${h.viewId}`);
  lines.push('');
  lines.push(`schemaVersion: ${model.schemaVersion}`);
  lines.push(`viewNodeId: ${model.viewNodeId}`);
  lines.push('');
  if (h.moduleName) {
    lines.push(`- **Module:** ${h.moduleName}`);
  }
  if (h.route) {
    lines.push(`- **Route:** \`${h.route}\``);
  }
  if (h.controllerFqn) {
    lines.push(`- **Controller FQN:** \`${h.controllerFqn}\``);
  }
  if (h.controllerFile) {
    lines.push(`- **Controller:** ${formatProvRef(h.controllerProvenance)} (\`${h.controllerFile}\`)`);
  } else {
    lines.push(`- **Controller:** ${formatProvRef(h.controllerProvenance)}`);
  }
  if (h.descriptorPath) {
    lines.push(`- **Descriptor path:** \`${h.descriptorPath}\``);
  }
  if (h.descriptorFile && h.descriptorProvenance) {
    lines.push(
      `- **Descriptor:** ${formatProvRef(h.descriptorProvenance)} (\`${h.descriptorFile}\`)`,
    );
  }
  if (h.orphanDescriptor) {
    lines.push('- **Note:** descriptor-only view (no `@ViewController`)');
  }
  lines.push('');

  lines.push('## Data containers');
  lines.push('');
  if (model.dataContainers.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const dc of model.dataContainers) {
      const entity = dc.entityFqn ? ` → entity \`${dc.entityFqn}\`` : '';
      const prop = dc.property ? ` property \`${dc.property}\`` : '';
      lines.push(
        `- **${dc.containerId}** (${dc.containerKind}${dc.collection ? ', collection' : ''})${entity}${prop} — ${formatProvRef(dc.provenance)}`,
      );
    }
  }
  lines.push('');

  lines.push('## Role view policies');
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
          `- **${grantKindLabel(p.grantKind)}:** ${p.summary} — ${formatProvRef(p.provenance)}`,
        );
      }
      lines.push('');
    }
  }

  lines.push('## Menu items');
  lines.push('');
  if (model.menuItems.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const m of model.menuItems) {
      const view = m.viewId ? ` → ${m.viewId}` : '';
      lines.push(
        `- **${m.title}** (${m.itemId})${view} — ${formatProvRef(m.provenance)}`,
      );
    }
  }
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

export function formatViewContextMarkdown(
  result: ProjectScanResult,
  viewNodeId: string,
  options?: FormatViewContextOptions,
): string {
  const built = buildViewContextModel(result, viewNodeId);
  if (!built) {
    return `# View not found\n\nNo view with id \`${viewNodeId}\` in the current scan.\n`;
  }

  const { model, excludedPathCount } = prepareViewContextForExport(
    built,
    options?.workspaceRoot,
  );

  let md = formatViewContextFromModel(model);
  if (excludedPathCount > 0) {
    md += `\n\n_Excluded ${excludedPathCount} file(s) by .cursorignore._\n`;
  }
  return md;
}