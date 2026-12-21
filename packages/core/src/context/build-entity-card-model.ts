import { SCHEMA_VERSION, type EntityFact, type ProjectScanResult } from '../model/index.js';

import { buildFeatureBindings } from '../linking/feature-linking.js';
import { buildProjectIndexes } from '../indexes/project-indexes.js';
import {
  collectEntityRelatedPaths,
  entityScopedConflicts,
  entityScopedGaps,
  entityScopedUnresolved,
} from './entity-issues.js';
import { provenanceFromPath, toProvenanceRef } from './provenance-ref.js';
import type {
  EntityCardAttributeRow,
  EntityCardDiagnostics,
  EntityCardLiquibaseLink,
  EntityCardMenuLink,
  EntityCardModel,
  EntityCardRelationRow,
  EntityCardRolePolicyRow,
  EntityCardRoleRow,
  EntityCardScanIssueRow,
  EntityCardViewLink,
  EntityKindBadge,
  RolePolicyLevel,
} from './entity-card-types.js';

function entityKindBadge(entity: EntityFact): EntityKindBadge {
  if (entity.isMappedSuperclass) {
    return 'MappedSuperclass';
  }
  if (entity.isEmbeddable) {
    return 'Embeddable';
  }
  if (entity.isDtoEntity) {
    return 'DTO';
  }
  return 'JPA';
}

function attributeFlags(attr: {
  isId?: boolean;
  notNull?: boolean;
  composition?: boolean;
  version?: boolean;
  transient?: boolean;
}): string[] {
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
  return flags;
}

function buildRoles(
  result: ProjectScanResult,
  entity: EntityFact,
  entityViewLogicalIds: Set<string>,
  roleIds: Set<string> | undefined,
): EntityCardRoleRow[] {
  if (!roleIds || roleIds.size === 0) {
    return [];
  }

  const rows: EntityCardRoleRow[] = [];
  for (const roleId of [...roleIds].sort()) {
    const role = result.roles.find((r) => r.id === roleId);
    if (!role) {
      continue;
    }
    const policies: EntityCardRolePolicyRow[] = [];

    const pushPolicy = (level: RolePolicyLevel, summary: string, provenance: EntityCardRolePolicyRow['provenance']) => {
      policies.push({ level, summary, provenance });
    };

    for (const p of result.roleEntityPolicies.filter((x) => x.roleId === roleId)) {
      if (!p.wildcardEntity && p.entityId && p.entityId !== entity.id) {
        continue;
      }
      pushPolicy(
        'entity',
        `${p.wildcardEntity ? '*' : p.entityFqn ?? p.entityNameRef ?? '?'}: ${p.actions.join(', ')}`,
        toProvenanceRef(p.provenance),
      );
    }

    for (const p of result.roleEntityAttributePolicies.filter((x) => x.roleId === roleId)) {
      if (!p.wildcardEntity && p.entityId && p.entityId !== entity.id) {
        continue;
      }
      pushPolicy(
        'entityAttribute',
        `${p.wildcardEntity ? '*' : p.entityFqn ?? '?'}: ${p.attributes.join(', ')} (${p.action ?? 'VIEW'})`,
        toProvenanceRef(p.provenance),
      );
    }

    for (const p of result.roleViewPolicies.filter((x) => x.roleId === roleId)) {
      const touches =
        p.wildcardViews ||
        p.viewIds.some((id) => entityViewLogicalIds.has(id)) ||
        p.resolvedViewIds.some((id) => {
          const view = result.views.find((v) => v.viewId === id || v.id === id);
          return view && entityViewLogicalIds.has(view.viewId);
        });
      if (!touches) {
        continue;
      }
      pushPolicy(
        'view',
        p.wildcardViews ? '*' : p.viewIds.join(', '),
        toProvenanceRef(p.provenance),
      );
    }

    for (const p of result.roleMenuPolicies.filter((x) => x.roleId === roleId)) {
      pushPolicy(
        'menu',
        p.wildcardMenus ? '*' : p.menuIds.join(', '),
        toProvenanceRef(p.provenance),
      );
    }

    for (const p of result.roleJpqlPolicies.filter((x) => x.roleId === roleId)) {
      if (p.entityId && p.entityId !== entity.id) {
        continue;
      }
      pushPolicy('jpql', p.entityFqn ?? p.entityClassRef ?? '?', toProvenanceRef(p.provenance));
    }

    for (const p of result.rolePredicatePolicies.filter((x) => x.roleId === roleId)) {
      if (p.entityId && p.entityId !== entity.id) {
        continue;
      }
      pushPolicy(
        'predicate',
        `${p.entityFqn ?? '?'}: ${p.actions.join(', ')}`,
        toProvenanceRef(p.provenance),
      );
    }

    for (const p of result.roleSpecificPolicies.filter((x) => x.roleId === roleId)) {
      pushPolicy('specific', p.resources.join(', '), toProvenanceRef(p.provenance));
    }

    if (policies.length === 0) {
      continue;
    }

    rows.push({
      roleId: role.id,
      code: role.code ?? role.fqn.split('.').pop() ?? role.fqn,
      roleKind: role.roleKind,
      fqn: role.fqn,
      policies,
      provenance: toProvenanceRef(role.provenance),
    });
  }

  return rows;
}

function buildDiagnostics(
  result: ProjectScanResult,
  entity: EntityFact,
  diagnosticIds: Set<string> | undefined,
  relatedPaths: Set<string>,
): EntityCardDiagnostics {
  const filterFinding = (id: string, entityId?: string): boolean => {
    if (entityId && entityId !== entity.id) {
      return false;
    }
    if (diagnosticIds && !diagnosticIds.has(id)) {
      return false;
    }
    return true;
  };

  const violations = result.diagnostics
    .filter((d) => d.status === 'violation' && filterFinding(d.id, d.entityId))
    .map((d) => ({
      ruleId: d.ruleId,
      subject: d.subject,
      message: d.message,
      status: d.status,
      provenance: toProvenanceRef(d.provenance),
    }));

  const unknown = result.diagnostics
    .filter((d) => d.status === 'unknown' && filterFinding(d.id, d.entityId))
    .map((d) => ({
      ruleId: d.ruleId,
      subject: d.subject,
      message: d.message,
      status: d.status,
      provenance: toProvenanceRef(d.provenance),
    }));

  const gaps = entityScopedGaps(result, entity, relatedPaths);
  const parseErrors: EntityCardScanIssueRow[] = gaps
    .filter((g) => g.kind === 'parse-error')
    .map((g) => ({
      kind: g.kind,
      message: g.message,
      path: g.path,
      provenance: g.provenance ? toProvenanceRef(g.provenance) : undefined,
    }));
  const otherGaps: EntityCardScanIssueRow[] = gaps
    .filter((g) => g.kind !== 'parse-error')
    .map((g) => ({
      kind: g.kind,
      message: g.message,
      path: g.path,
      provenance: g.provenance ? toProvenanceRef(g.provenance) : undefined,
    }));

  const unresolved: EntityCardScanIssueRow[] = entityScopedUnresolved(
    result,
    entity,
    relatedPaths,
  ).map((u) => ({
    kind: u.kind,
    message: u.message,
    symbol: u.symbol,
    provenance: u.provenance ? toProvenanceRef(u.provenance) : undefined,
    path: u.fromPath,
  }));

  const conflicts: EntityCardScanIssueRow[] = entityScopedConflicts(result, entity.id).map(
    (c) => ({
      kind: c.kind,
      message: c.message,
      symbol: c.symbol,
      provenance: c.provenance ? toProvenanceRef(c.provenance) : undefined,
    }),
  );

  return {
    violations,
    unknown,
    parseErrors,
    otherGaps,
    unresolved,
    conflicts,
  };
}

export function buildEntityCardModel(
  result: ProjectScanResult,
  entityId: string,
): EntityCardModel | undefined {
  const entity = result.entities.find((e) => e.id === entityId);
  if (!entity) {
    return undefined;
  }

  const indexes = buildProjectIndexes(result);
  const bindings = buildFeatureBindings(result, indexes);
  const relatedPaths = collectEntityRelatedPaths(result, entity, indexes, bindings);

  const moduleName = indexes.moduleNameById.get(entity.moduleId);

  const attributes: EntityCardAttributeRow[] = (
    indexes.attributesByEntityId.get(entity.id) ?? []
  ).map((attr) => ({
    name: attr.name,
    javaType: attr.javaType,
    columnName: attr.columnName,
    flags: attributeFlags(attr),
    nullable: !attr.notNull && !attr.jpaNotNullable && !attr.isId,
    provenance: toProvenanceRef(attr.provenance),
  }));

  const relations: EntityCardRelationRow[] = (
    indexes.relationsByEntityId.get(entity.id) ?? []
  ).map((rel) => {
    const attr = indexes.attributeById.get(rel.attributeId);
    return {
      name: attr?.name ?? rel.attributeId,
      target: rel.targetEntityFqn ?? rel.targetEntityRef ?? '?',
      kind: rel.kind,
      mappedBy: rel.mappedBy,
      joinColumn: attr?.columnName,
      fetch: rel.fetch,
      composition: rel.composition ?? false,
      provenance: toProvenanceRef(rel.provenance),
    };
  });

  const viewFactIds = bindings.viewsByEntityId.get(entity.id) ?? new Set<string>();
  const views: EntityCardViewLink[] = [];
  const entityViewLogicalIds = new Set<string>();
  for (const vid of [...viewFactIds].sort()) {
    const view = result.views.find((v) => v.id === vid);
    if (!view) {
      continue;
    }
    entityViewLogicalIds.add(view.viewId);
    const dcs = result.viewDataContainers
      .filter((dc) => dc.viewId === view.viewId && dc.entityId === entity.id)
      .map((dc) => dc.containerId);
    views.push({
      viewId: view.viewId,
      route: view.route,
      controllerFile: view.controllerFile,
      controllerProvenance: view.controllerFile ? toProvenanceRef(view.provenance) : undefined,
      descriptorFile: view.descriptorFile,
      descriptorProvenance: view.descriptorProvenance
        ? toProvenanceRef(view.descriptorProvenance)
        : undefined,
      dataContainers: dcs,
    });
  }
  views.sort((a, b) => a.viewId.localeCompare(b.viewId));

  const liquibase: EntityCardLiquibaseLink[] = [];
  for (const opId of [...(bindings.liquibaseOpIdsByEntityId.get(entity.id) ?? [])].sort()) {
    const op = result.liquibaseOperations.find((o) => o.id === opId);
    if (!op) {
      continue;
    }
    const cs = result.liquibaseChangesets.find((c) => c.id === op.changesetFactId);
    const changelog = cs
      ? result.liquibaseChangelogs.find((ch) => ch.id === cs.changelogId)
      : undefined;
    liquibase.push({
      changelogFile: changelog?.file ?? op.provenance.file,
      changesetLabel: cs ? `${cs.author}:${cs.changesetId}` : op.changesetFactId,
      operationKind: op.kind,
      tableName: op.tableName,
      provenance: toProvenanceRef(op.provenance),
    });
  }

  const menuItems: EntityCardMenuLink[] = [];
  for (const itemId of [...(bindings.menuItemIdsByEntityId.get(entity.id) ?? [])].sort()) {
    const item = result.menuItems.find((m) => m.id === itemId);
    if (!item || item.menuItemKind === 'separator') {
      continue;
    }
    menuItems.push({
      title: item.title ?? item.itemId,
      itemId: item.itemId,
      viewId: item.resolvedViewId ?? item.viewId,
      provenance: toProvenanceRef(item.provenance),
    });
  }

  const messageEntryIds = bindings.messageEntryIdsByEntityId.get(entity.id) ?? new Set<string>();
  const missingKeySubjects = new Set(
    result.diagnostics
      .filter((d) => d.ruleId === 'missing-message-key' && d.entityId === entity.id)
      .map((d) => d.subject),
  );

  const entriesByLocale = new Map<string, EntityCardModel['translations'][0]['entries']>();
  for (const entryId of messageEntryIds) {
    const entry = result.messageEntries.find((e) => e.id === entryId);
    if (!entry) {
      continue;
    }
    const locale = entry.locale || 'default';
    const list = entriesByLocale.get(locale) ?? [];
    list.push({
      key: entry.key,
      value: entry.value,
      missingKey: missingKeySubjects.has(entry.key),
      provenance: toProvenanceRef(entry.provenance),
    });
    entriesByLocale.set(locale, list);
  }
  for (const [, list] of entriesByLocale) {
    list.sort((a, b) => a.key.localeCompare(b.key));
  }
  for (const subject of missingKeySubjects) {
    const already = [...entriesByLocale.values()].some((list) =>
      list.some((e) => e.key === subject),
    );
    if (!already) {
      const prov = provenanceFromPath(entity.javaFile, entity.provenance.line, 'heuristic');
      if (!prov) {
        continue;
      }
      const list = entriesByLocale.get('default') ?? [];
      list.push({
        key: subject,
        value: '',
        missingKey: true,
        provenance: prov,
      });
      entriesByLocale.set('default', list);
    }
  }

  const translationsFinal = [...entriesByLocale.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([locale, entries]) => ({ locale, entries }));

  const diagnostics = buildDiagnostics(
    result,
    entity,
    bindings.diagnosticsByEntityId.get(entity.id),
    relatedPaths,
  );

  return {
    schemaVersion: SCHEMA_VERSION,
    entityId: entity.id,
    header: {
      displayName: entity.entityName || entity.fqn,
      fqn: entity.fqn,
      kind: entityKindBadge(entity),
      tableName: entity.tableName,
      superclassFqn: entity.superclassFqn,
      moduleName,
      javaFile: entity.javaFile,
      provenance: toProvenanceRef(entity.provenance),
    },
    attributes,
    relations,
    roles: buildRoles(result, entity, entityViewLogicalIds, bindings.rolesByEntityId.get(entity.id)),
    translations: translationsFinal,
    whereItLives: {
      views,
      liquibase,
      menuItems,
    },
    diagnostics,
  };
}