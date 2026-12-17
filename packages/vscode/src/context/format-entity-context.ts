import type { EntityFact, ProjectScanResult } from '@jmix-navigator/core';

import { buildProjectIndexes } from '../tree/indexes.js';
import { formatProvenance } from './provenance-format.js';

function entityKindHeading(entity: EntityFact): string {
  if (entity.isMappedSuperclass) {
    return 'MappedSuperclass';
  }
  if (entity.isEmbeddable) {
    return 'Embeddable entity';
  }
  if (entity.isDtoEntity) {
    return 'DTO entity';
  }
  return 'JPA entity';
}

function attributeFlags(attr: {
  isId?: boolean;
  notNull?: boolean;
  composition?: boolean;
  version?: boolean;
  transient?: boolean;
}): string {
  const flags: string[] = [];
  if (attr.isId) {
    flags.push('@Id');
  }
  if (attr.notNull) {
    flags.push('@NotNull');
  }
  if (attr.composition) {
    flags.push('@Composition');
  }
  if (attr.version) {
    flags.push('@Version');
  }
  if (attr.transient) {
    flags.push('@Transient');
  }
  return flags.length > 0 ? ` ${flags.join(' ')}` : '';
}

function issuesForEntity(
  result: ProjectScanResult,
  entity: EntityFact,
): {
  gaps: ProjectScanResult['gaps'];
  unresolved: ProjectScanResult['unresolved'];
  conflicts: ProjectScanResult['conflicts'];
} {
  const gaps = result.gaps.filter(
    (g) =>
      g.path === entity.javaFile ||
      (g.path !== undefined && g.path.includes(entity.fqn.replace(/\./g, '/'))),
  );

  const unresolved = result.unresolved.filter(
    (u) =>
      u.fromPath === entity.javaFile ||
      u.symbol === entity.fqn ||
      u.symbol === entity.entityName,
  );

  const conflicts = result.conflicts.filter((c) => c.nodeIds.includes(entity.id));

  return { gaps, unresolved, conflicts };
}

export function formatEntityContextMarkdown(
  result: ProjectScanResult,
  entityId: string,
): string {
  const entity = result.entities.find((e) => e.id === entityId);
  if (!entity) {
    return `# Entity not found\n\nNo entity with id \`${entityId}\` in the current scan.\n`;
  }

  const indexes = buildProjectIndexes(result);
  const moduleName = indexes.moduleNameById.get(entity.moduleId);
  const lines: string[] = [];

  lines.push(`# ${entity.entityName || entity.fqn}`);
  lines.push('');
  lines.push(`- **FQN:** \`${entity.fqn}\``);
  lines.push(`- **Kind:** ${entityKindHeading(entity)}`);
  if (moduleName) {
    lines.push(`- **Module:** ${moduleName}`);
  }
  if (entity.tableName) {
    lines.push(`- **Table:** \`${entity.tableName}\``);
  }
  if (entity.superclassFqn) {
    lines.push(`- **Superclass:** \`${entity.superclassFqn}\``);
  }
  lines.push(`- **Source:** ${formatProvenance(entity.provenance)}`);
  if (entity.javaFile) {
    lines.push(`- **File:** \`${entity.javaFile}\``);
  }
  lines.push('');

  lines.push('## Attributes');
  lines.push('');
  const attributes = indexes.attributesByEntityId.get(entity.id) ?? [];
  if (attributes.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const attr of attributes) {
      const col = attr.columnName ? ` column \`${attr.columnName}\`` : '';
      lines.push(
        `- **${attr.name}:** \`${attr.javaType}\`${attributeFlags(attr)}${col} — ${formatProvenance(attr.provenance)}`,
      );
    }
  }
  lines.push('');

  lines.push('## Relations');
  lines.push('');
  const relations = indexes.relationsByEntityId.get(entity.id) ?? [];
  if (relations.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const rel of relations) {
      const attr = indexes.attributeById.get(rel.attributeId);
      const name = attr?.name ?? rel.attributeId;
      const target = rel.targetEntityFqn ?? rel.targetEntityRef ?? '?';
      const extras: string[] = [rel.kind];
      if (rel.mappedBy) {
        extras.push(`mappedBy=${rel.mappedBy}`);
      }
      if (rel.fetch) {
        extras.push(`fetch=${rel.fetch}`);
      }
      if (rel.composition) {
        extras.push('composition');
      }
      lines.push(
        `- **${name}** → \`${target}\` (${extras.join(', ')}) — ${formatProvenance(rel.provenance)}`,
      );
    }
  }
  lines.push('');

  lines.push('## Views using this entity');
  lines.push('');
  const containers = result.viewDataContainers.filter((dc) => dc.entityId === entity.id);
  const viewIds = [...new Set(containers.map((c) => c.viewId))];
  const views = viewIds
    .map((viewId) => result.views.find((v) => v.viewId === viewId))
    .filter((v): v is NonNullable<typeof v> => v !== undefined);

  if (views.length === 0) {
    lines.push('_(none)_');
  } else {
    for (const view of views.sort((a, b) => a.viewId.localeCompare(b.viewId))) {
      const dcs = containers.filter((c) => c.viewId === view.viewId);
      const dcIds = dcs.map((c) => c.containerId).join(', ');
      lines.push(`### ${view.viewId}`);
      if (view.route) {
        lines.push(`- **Route:** \`${view.route}\``);
      }
      lines.push(`- **Data containers:** ${dcIds || '—'}`);
      if (view.controllerFile) {
        lines.push(
          `- **Controller:** ${formatProvenance(view.provenance)} (\`${view.controllerFile}\`)`,
        );
      }
      if (view.descriptorFile && view.descriptorProvenance) {
        lines.push(
          `- **Descriptor:** ${formatProvenance(view.descriptorProvenance)} (\`${view.descriptorFile}\`)`,
        );
      }
      lines.push('');
    }
  }

  const { gaps, unresolved, conflicts } = issuesForEntity(result, entity);
  if (gaps.length > 0 || unresolved.length > 0 || conflicts.length > 0) {
    lines.push('## Issues involving this entity');
    lines.push('');
    if (conflicts.length > 0) {
      lines.push('### Conflicts');
      for (const c of conflicts) {
        const prov = c.provenance ? ` — ${formatProvenance(c.provenance)}` : '';
        lines.push(`- **${c.kind}:** ${c.message} (\`${c.symbol}\`)${prov}`);
      }
      lines.push('');
    }
    if (unresolved.length > 0) {
      lines.push('### Unresolved');
      for (const u of unresolved) {
        const prov = u.provenance ? ` — ${formatProvenance(u.provenance)}` : '';
        lines.push(`- ${u.message}${u.symbol ? ` (\`${u.symbol}\`)` : ''}${prov}`);
      }
      lines.push('');
    }
    if (gaps.length > 0) {
      lines.push('### Gaps');
      for (const g of gaps) {
        const prov = g.provenance ? ` — ${formatProvenance(g.provenance)}` : '';
        lines.push(`- **${g.kind}:** ${g.message}${prov}`);
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push(
    '_Generated by Jmix Navigator. Provenance uses repo-relative paths and 1-based lines; confidence is explicit, derived, or heuristic._',
  );

  return lines.join('\n');
}