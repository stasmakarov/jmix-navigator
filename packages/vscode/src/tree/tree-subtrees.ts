import {
  logicalMessageBundleId,
  type BeanFact,
  DataRepositoryFact,
  DiagnosticFinding,
  EntityFact,
  EnumFact,
  LiquibaseChangesetFact,
  LiquibaseOperationFact,
  MenuItemFact,
  MessageBundleFact,
  ProjectScanResult,
  RelationFact,
  RoleFact,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
  ViewFact,
} from '@jmix-navigator/core';

import type { ProjectIndexes } from './indexes.js';
import { moduleTag } from './indexes.js';
import type { TreeLocation, TreeNode } from './types.js';
import {
  displayId,
  loc,
  noneChild,
  pushChild,
  ROOT_ID,
  section,
  treeIdScope,
} from './tree-helpers.js';

function entityKindLabel(entity: EntityFact): string {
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

function entityIconId(entity: EntityFact): string {
  if (entity.isMappedSuperclass) {
    return 'symbol-interface';
  }
  if (entity.isEmbeddable) {
    return 'symbol-struct';
  }
  if (entity.isDtoEntity) {
    return 'symbol-interface';
  }
  return 'symbol-class';
}

function attributeFlags(attr: {
  isId?: boolean;
  notNull?: boolean;
  composition?: boolean;
  version?: boolean;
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
  return flags;
}

function jmixVersionProvenance(result: ProjectScanResult): TreeLocation | undefined {
  const p =
    result.jmix.provenance.find((x) => x.confidence === 'explicit') ??
    result.jmix.provenance[0];
  return p ? loc(p.file, p.line) : undefined;
}

export function buildProjectPropertiesSubtree(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
): void {
  const sectionId = 'section:project-properties';
  const propsSection: TreeNode = {
    id: sectionId,
    kind: 'section',
    label: 'Project Properties',
    iconId: 'settings-gear',
    contextValue: 'jmixProjectProperties',
  };
  pushChild(childrenByParentId, ROOT_ID, propsSection);

  const pp = result.projectProperties;

  if (result.jmix.jmixVersion) {
    pushChild(childrenByParentId, sectionId, {
      id: 'prop:jmix-version',
      kind: 'property',
      label: `Jmix version: ${result.jmix.jmixVersion}`,
      location: jmixVersionProvenance(result),
      iconId: 'info',
    });
  }

  if (pp?.javaVersion) {
    pushChild(childrenByParentId, sectionId, {
      id: 'prop:java-version',
      kind: 'property',
      label: `Java version: ${pp.javaVersion.value}`,
      location: loc(pp.javaVersion.provenance?.file, pp.javaVersion.provenance?.line),
      iconId: 'info',
    });
  }

  if (pp?.locales && pp.locales.length > 0) {
    const localeText = pp.locales.map((l) => l.value).join(', ');
    const firstProv = pp.locales.find((l) => l.provenance)?.provenance;
    pushChild(childrenByParentId, sectionId, {
      id: 'prop:locales',
      kind: 'property',
      label: `Locales: ${localeText}`,
      location: loc(firstProv?.file, firstProv?.line),
      iconId: 'info',
    });
  }

  if (pp?.entityViewPrefix) {
    pushChild(childrenByParentId, sectionId, {
      id: 'prop:id-prefix',
      kind: 'property',
      label: `Entity/View prefix: ${pp.entityViewPrefix}`,
      tooltip: 'Stripped from tree labels; full IDs preserved in tooltips and exports.',
      iconId: 'info',
    });
  }

  if (pp?.repositories && pp.repositories.length > 0) {
    if (pp.repositories.length <= 2) {
      const summary = pp.repositories.map((r) => r.label).join(', ');
      const firstProv = pp.repositories[0]?.provenance;
      pushChild(childrenByParentId, sectionId, {
        id: 'prop:repositories-summary',
        kind: 'property',
        label: `Repositories: ${summary}`,
        location: loc(firstProv?.file, firstProv?.line),
        iconId: 'package',
      });
    } else {
      const repoSection = section('prop:repositories', 'Repositories', 'package');
      pushChild(childrenByParentId, sectionId, repoSection);
      for (const r of pp.repositories) {
        pushChild(childrenByParentId, repoSection.id, {
          id: `prop:repo:${r.id}`,
          kind: 'property',
          label: r.url ? `${r.label} (${r.url})` : r.label,
          location: loc(r.provenance?.file, r.provenance?.line),
          iconId: 'package',
        });
      }
    }
  }

  if (result.modules.length > 1) {
    const modSection = section(
      'prop:modules',
      `Modules (${result.modules.length})`,
      'folder-library',
    );
    pushChild(childrenByParentId, sectionId, modSection);
    for (const mod of result.modules) {
      pushChild(childrenByParentId, modSection.id, {
        id: `prop:module:${mod.id}`,
        kind: 'property',
        label: `${mod.projectPath} → ${mod.directory}`,
        location: mod.buildFile ? loc(mod.buildFile, 1) : undefined,
        iconId: 'folder-library',
      });
    }
  }
}

export function buildEntityNode(
  entity: EntityFact,
  indexes: ProjectIndexes,
  idPrefix: string | undefined,
): TreeNode {
  const tag = moduleTag(indexes, entity.moduleId);
  const { label, tooltip } = displayId(
    entity.entityName || entity.fqn,
    idPrefix,
    `${entityKindLabel(entity)} · ${entity.fqn}`,
  );
  return {
    id: `tree:entity:${entity.id}`,
    kind: 'entity',
    entityId: entity.id,
    contextValue: 'jmixEntity',
    label,
    description: tag,
    tooltip,
    iconId: entityIconId(entity),
    location: loc(entity.javaFile, entity.provenance.line),
  };
}

function relationLeaf(
  rel: RelationFact,
  indexes: ProjectIndexes,
  incoming: boolean,
): TreeNode {
  const attr = indexes.attributeById.get(rel.attributeId);
  const sourceEntity = indexes.entityById.get(rel.entityId);
  const name = incoming
    ? (sourceEntity?.entityName ?? rel.entityId)
  : (attr?.name ?? rel.attributeId);
  const parts = [rel.kind.replace(/_/g, ' '), rel.targetEntityFqn ?? rel.targetEntityRef ?? '?'];
  if (rel.mappedBy) {
    parts.push(`mappedBy=${rel.mappedBy}`);
  }
  if (rel.composition) {
    parts.push('composition');
  }
  const arrow = incoming ? '←' : '→';
  return {
    id: `tree:relation:${incoming ? 'in' : 'out'}:${rel.id}`,
    kind: 'relation',
    label: incoming
      ? `${name} ${arrow} ${parts.join(', ')}`
      : `${name} ${arrow} ${parts.join(', ')}`,
    iconId: 'references',
    location: loc(rel.provenance.file, rel.provenance.line),
  };
}

export function buildEntityAttributesRelations(
  entity: EntityFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  entityNodeId: string,
  idPrefix: string | undefined,
  options: { includeViews?: boolean; includeReposAndBeans?: boolean },
): void {
  const attrsSection = section(`entity:${entity.id}:attrs`, 'Attributes', 'symbol-field');
  pushChild(childrenByParentId, entityNodeId, attrsSection);

  const attributes = indexes.attributesByEntityId.get(entity.id) ?? [];
  if (attributes.length === 0) {
    pushChild(childrenByParentId, attrsSection.id, noneChild(attrsSection.id, 'empty'));
  } else {
    for (const attr of attributes) {
      const flags = attributeFlags(attr);
      const flagText = flags.length > 0 ? ` ${flags.join(' ')}` : '';
      pushChild(childrenByParentId, attrsSection.id, {
        id: `tree:attribute:${attr.id}`,
        kind: 'attribute',
        label: `${attr.name}: ${attr.javaType}${flagText}`,
        iconId: 'symbol-field',
        location: loc(attr.provenance.file, attr.provenance.line),
      });
    }
  }

  const refersSection = section(`entity:${entity.id}:refers-to`, 'Refers to', 'references');
  pushChild(childrenByParentId, entityNodeId, refersSection);
  const relations = indexes.relationsByEntityId.get(entity.id) ?? [];
  if (relations.length === 0) {
    pushChild(childrenByParentId, refersSection.id, noneChild(refersSection.id, 'empty'));
  } else {
    for (const rel of relations) {
      pushChild(childrenByParentId, refersSection.id, relationLeaf(rel, indexes, false));
    }
  }

  const referencedSection = section(
    `entity:${entity.id}:referenced-by`,
    'Referenced by',
    'references',
  );
  pushChild(childrenByParentId, entityNodeId, referencedSection);
  const incoming = indexes.incomingRelationsByEntityId.get(entity.id) ?? [];
  if (incoming.length === 0) {
    pushChild(childrenByParentId, referencedSection.id, noneChild(referencedSection.id, 'empty'));
  } else {
    for (const rel of incoming) {
      pushChild(childrenByParentId, referencedSection.id, relationLeaf(rel, indexes, true));
    }
  }

  const includeViews = options.includeViews === true;
  const includeReposAndBeans = options.includeReposAndBeans === true;

  if (includeReposAndBeans) {
    const repos = indexes.dataRepositoriesByEntityId.get(entity.id) ?? [];
    const repoSection = section(`entity:${entity.id}:data-repos`, 'Data Repositories', 'repo');
    repoSection.description = String(repos.length);
    pushChild(childrenByParentId, entityNodeId, repoSection);
    if (repos.length === 0) {
      pushChild(childrenByParentId, repoSection.id, noneChild(repoSection.id, 'empty'));
    } else {
      for (const repo of repos) {
        pushChild(childrenByParentId, repoSection.id, entityDataRepositoryNode(repo, indexes));
      }
    }

    const entityBeans = indexes.beansByEntityId.get(entity.id) ?? [];
    const beanSection = section(`entity:${entity.id}:beans`, 'Beans', 'symbol-class');
    beanSection.description = String(entityBeans.length);
    pushChild(childrenByParentId, entityNodeId, beanSection);
    if (entityBeans.length === 0) {
      pushChild(childrenByParentId, beanSection.id, noneChild(beanSection.id, 'empty'));
    } else {
      for (const bean of entityBeans) {
        pushChild(childrenByParentId, beanSection.id, entityBeanNode(bean, indexes));
      }
    }
  }

  if (includeViews) {
    const viewsSection = section(`entity:${entity.id}:views`, 'Views', 'link');
    pushChild(childrenByParentId, entityNodeId, viewsSection);
    const views = indexes.viewsByEntityId.get(entity.id) ?? [];
    if (views.length === 0) {
      pushChild(childrenByParentId, viewsSection.id, noneChild(viewsSection.id, 'empty'));
    } else {
      for (const view of views) {
        const route = view.route ? ` · ${view.route}` : '';
        const { label: viewLabel, tooltip: viewTooltip } = displayId(
          view.viewId,
          idPrefix,
          view.viewId,
        );
        pushChild(childrenByParentId, viewsSection.id, {
          id: `tree:entityView:${entity.id}:${view.id}`,
          kind: 'viewRef',
          label: `${viewLabel}${route}`,
          tooltip: viewTooltip,
          iconId: 'link',
          location: loc(view.controllerFile ?? view.descriptorFile, view.provenance.line),
        });
      }
    }
  }
}

function entityDataRepositoryNode(repo: DataRepositoryFact, _indexes: ProjectIndexes): TreeNode {
  return {
    id: `tree:entityRepo:${repo.id}`,
    kind: 'dataRepository',
    label: repo.name,
    description: repo.packageName,
    tooltip: repo.fqn,
    iconId: 'repo',
    location: loc(repo.provenance.file, repo.provenance.line),
  };
}

function entityBeanNode(bean: BeanFact, indexes: ProjectIndexes): TreeNode {
  void indexes;
  return {
    id: `tree:entityBean:${bean.id}`,
    kind: 'bean',
    label: bean.name,
    description: bean.packageName,
    tooltip: bean.fqn,
    iconId: 'symbol-class',
    location: loc(bean.provenance.file, bean.provenance.line),
  };
}

export function buildEntitySubtreeUnderParent(
  entity: EntityFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  idPrefix: string | undefined,
  entityLinkOptions: { includeViews?: boolean; includeReposAndBeans?: boolean },
): TreeNode {
  const entityNode = buildEntityNode(entity, indexes, idPrefix);
  pushChild(childrenByParentId, parentSectionId, entityNode);
  buildEntityAttributesRelations(
    entity,
    indexes,
    childrenByParentId,
    entityNode.id,
    idPrefix,
    entityLinkOptions,
  );
  return entityNode;
}

export function buildEnumSubtree(
  en: EnumFact,
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
): void {
  const tag = moduleTag(indexes, en.moduleId);
  const enumNode: TreeNode = {
    id: `tree:enum:${en.id}`,
    kind: 'enum',
    enumId: en.id,
    contextValue: 'jmixEnum',
    label: en.fqn.split('.').pop() ?? en.fqn,
    description: tag,
    tooltip: en.fqn,
    iconId: 'symbol-enum',
    location: loc(en.javaFile, en.provenance.line),
  };
  pushChild(childrenByParentId, parentSectionId, enumNode);

  const values = result.enumValues.filter((v) => v.enumId === en.id);
  if (values.length === 0) {
    pushChild(childrenByParentId, enumNode.id, noneChild(enumNode.id, 'values:empty', '(no constants)'));
  } else {
    for (const val of values) {
      const idPart =
        val.persistedId !== undefined ? ` (id=${String(val.persistedId)})` : '';
      pushChild(childrenByParentId, enumNode.id, {
        id: `tree:enumValue:${val.id}`,
        kind: 'enumValue',
        label: `${val.name}${idPart}`,
        iconId: 'symbol-enum-member',
        location: loc(val.provenance.file, val.provenance.line),
      });
    }
  }
}

export function buildViewSubtree(
  view: ViewFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  idPrefix: string | undefined,
  idScope?: string,
): void {
  const scope = treeIdScope(idScope);
  const tag = moduleTag(indexes, view.moduleId);
  const { label, tooltip } = displayId(view.viewId, idPrefix, view.controllerFqn ?? view.viewId);
  const viewNode: TreeNode = {
    id: `tree:view:${scope}${view.id}`,
    kind: 'view',
    viewId: view.id,
    contextValue: 'jmixView',
    label,
    description: tag,
    tooltip,
    iconId: 'window',
    location: loc(view.controllerFile ?? view.descriptorFile, view.provenance.line),
  };
  pushChild(childrenByParentId, parentSectionId, viewNode);

  if (view.controllerFile) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${scope}${view.id}:controller`,
      kind: 'sourceFile',
      label: 'Controller',
      iconId: 'file-code',
      location: loc(view.controllerFile, view.provenance.line),
    });
  }

  if (view.descriptorFile) {
    const descLine = view.descriptorProvenance?.line ?? view.provenance.line;
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${scope}${view.id}:descriptor`,
      kind: 'sourceFile',
      label: 'Descriptor XML',
      iconId: 'code',
      location: loc(view.descriptorFile, descLine),
    });
  }

  if (view.route) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${scope}${view.id}:route`,
      kind: 'route',
      label: `Route: ${view.route}`,
      iconId: 'link',
    });
  }

  const dcSection = section(`view:${scope}${view.id}:containers`, 'Data Containers', 'layers');
  pushChild(childrenByParentId, viewNode.id, dcSection);
  const containers = indexes.containersByViewId.get(view.viewId) ?? [];
  if (containers.length === 0) {
    pushChild(childrenByParentId, dcSection.id, noneChild(dcSection.id, 'empty'));
  } else {
    for (const dc of containers) {
      const entityPart = dc.entityFqn ? ` → ${dc.entityFqn}` : '';
      pushChild(childrenByParentId, dcSection.id, {
        id: `tree:container:${scope}${dc.id}`,
        kind: 'container',
        label: `${dc.containerId} (${dc.containerKind})${entityPart}`,
        iconId: 'layers',
        location: loc(dc.descriptorFile, dc.provenance.line),
      });
    }
  }
}

function rolePolicySummary(result: ProjectScanResult, roleId: string): string {
  const parts: string[] = [];
  const nEnt = result.roleEntityPolicies.filter((p) => p.roleId === roleId).length;
  const nAttr = result.roleEntityAttributePolicies.filter((p) => p.roleId === roleId).length;
  const nView = result.roleViewPolicies.filter((p) => p.roleId === roleId).length;
  const nMenu = result.roleMenuPolicies.filter((p) => p.roleId === roleId).length;
  const nJpql = result.roleJpqlPolicies.filter((p) => p.roleId === roleId).length;
  const nPred = result.rolePredicatePolicies.filter((p) => p.roleId === roleId).length;
  const nSpec = result.roleSpecificPolicies.filter((p) => p.roleId === roleId).length;
  if (nEnt > 0) {
    parts.push(`${nEnt} entity`);
  }
  if (nAttr > 0) {
    parts.push(`${nAttr} attr`);
  }
  if (nView > 0) {
    parts.push(`${nView} view`);
  }
  if (nMenu > 0) {
    parts.push(`${nMenu} menu`);
  }
  if (nJpql > 0) {
    parts.push(`${nJpql} jpql`);
  }
  if (nPred > 0) {
    parts.push(`${nPred} row`);
  }
  if (nSpec > 0) {
    parts.push(`${nSpec} specific`);
  }
  return parts.join(' · ') || '0 policies';
}

export function buildRoleSubtree(
  role: RoleFact,
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  idPrefix: string | undefined,
  idScope?: string,
): void {
  const display = role.code ?? role.fqn.split('.').pop() ?? role.fqn;
  const { label, tooltip } = displayId(display, idPrefix, role.fqn);
  // Feature mode reuses the same role under multiple entities; scope ids so
  // pushChild does not append the same policy children into a shared node.
  const scope = treeIdScope(idScope);
  const roleNode: TreeNode = {
    id: `tree:role:${scope}${role.id}`,
    kind: 'role',
    roleId: role.id,
    label,
    description: rolePolicySummary(result, role.id),
    tooltip: `${tooltip} (${role.roleKind})`,
    iconId: role.roleKind === 'row-level' ? 'lock' : 'shield',
    location: loc(role.javaFile, role.provenance.line),
  };
  pushChild(childrenByParentId, parentSectionId, roleNode);

  const pushPolicies = (
    sectionLabel: string,
    sectionKey: string,
    items: { id: string; label: string; location?: TreeLocation }[],
  ): void => {
    if (items.length === 0) {
      return;
    }
    const sec = section(`role:${scope}${role.id}:${sectionKey}`, sectionLabel, 'law');
    pushChild(childrenByParentId, roleNode.id, sec);
    for (const item of items) {
      pushChild(childrenByParentId, sec.id, {
        id: `tree:rolePolicy:${scope}${item.id}`,
        kind: 'rolePolicy',
        label: item.label,
        iconId: 'law',
        location: item.location,
      });
    }
  };

  pushPolicies(
    'Entity policies',
    'entity',
    result.roleEntityPolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: `${p.wildcardEntity ? '*' : p.entityFqn ?? p.entityNameRef ?? '?'}: ${p.actions.join(', ')}`,
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'Entity attribute policies',
    'attr',
    result.roleEntityAttributePolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: `${p.wildcardEntity ? '*' : p.entityFqn ?? '?'}: ${p.attributes.join(', ')} (${p.action ?? 'VIEW'})`,
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'View policies',
    'view',
    result.roleViewPolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: p.wildcardViews ? '*' : p.viewIds.join(', '),
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'Menu policies',
    'menu',
    result.roleMenuPolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: p.wildcardMenus ? '*' : p.menuIds.join(', '),
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'JPQL row-level',
    'jpql',
    result.roleJpqlPolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: p.entityFqn ?? p.entityClassRef ?? '?',
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'Predicate row-level',
    'predicate',
    result.rolePredicatePolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: `${p.entityFqn ?? '?'}: ${p.actions.join(', ')}`,
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );

  pushPolicies(
    'Specific policies',
    'specific',
    result.roleSpecificPolicies
      .filter((p) => p.roleId === role.id)
      .map((p) => ({
        id: p.id,
        label: p.resources.join(', '),
        location: loc(p.provenance.file, p.provenance.line),
      })),
  );
}

export function buildLiquibaseSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  operationFilter?: Set<string>,
  idScope?: string,
): void {
  const scope = treeIdScope(idScope);
  const changesetsByChangelog = new Map<string, LiquibaseChangesetFact[]>();
  for (const cs of result.liquibaseChangesets) {
    const list = changesetsByChangelog.get(cs.changelogId) ?? [];
    list.push(cs);
    changesetsByChangelog.set(cs.changelogId, list);
  }
  const opsByChangeset = new Map<string, LiquibaseOperationFact[]>();
  for (const op of result.liquibaseOperations) {
    if (operationFilter && !operationFilter.has(op.id)) {
      continue;
    }
    const list = opsByChangeset.get(op.changesetFactId) ?? [];
    list.push(op);
    opsByChangeset.set(op.changesetFactId, list);
  }

  const changelogs = [...result.liquibaseChangelogs].sort((a, b) =>
    a.file.localeCompare(b.file),
  );
  for (const changelog of changelogs) {
    const css = changesetsByChangelog.get(changelog.id) ?? [];
    if (operationFilter) {
      const anyInChangelog = css.some((cs) => (opsByChangeset.get(cs.id) ?? []).length > 0);
      if (!anyInChangelog) {
        continue;
      }
    }

    const chNode: TreeNode = {
      id: `tree:liquibaseChangelog:${scope}${changelog.id}`,
      kind: 'liquibaseChangelog',
      label: changelog.file.split('/').pop() ?? changelog.file,
      tooltip: changelog.file,
      iconId: 'database',
      location: loc(changelog.file, changelog.provenance.line),
    };
    pushChild(childrenByParentId, parentSectionId, chNode);

    for (const cs of css.sort((a, b) => a.line - b.line)) {
      const ops = (opsByChangeset.get(cs.id) ?? []).sort((a, b) =>
        a.provenance.line - b.provenance.line,
      );
      if (operationFilter && ops.length === 0) {
        continue;
      }
      const csNode: TreeNode = {
        id: `tree:liquibaseChangeset:${scope}${cs.id}`,
        kind: 'liquibaseChangeset',
        label: `${cs.author}:${cs.changesetId}`,
        iconId: 'git-commit',
        location: loc(cs.file, cs.line),
      };
      pushChild(childrenByParentId, chNode.id, csNode);
      for (const op of ops) {
        const tablePart = op.tableName ? ` ${op.tableName}` : '';
        const entity = op.entityId
          ? result.entities.find((e) => e.id === op.entityId)
          : undefined;
        const entityPart = entity ? ` → ${entity.entityName}` : '';
        pushChild(childrenByParentId, csNode.id, {
          id: `tree:liquibaseOperation:${scope}${op.id}`,
          kind: 'liquibaseOperation',
          label: `${op.kind}${tablePart}${entityPart}`,
          iconId: 'database',
          location: loc(op.provenance.file, op.provenance.line),
        });
      }
    }
  }
}

export function buildMessagesSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  entryFilter?: Set<string>,
): void {
  const keyCountByBundle = new Map<string, number>();
  for (const entry of result.messageEntries) {
    if (entryFilter && !entryFilter.has(entry.id)) {
      continue;
    }
    keyCountByBundle.set(entry.bundleId, (keyCountByBundle.get(entry.bundleId) ?? 0) + 1);
  }

  const bundles = [...result.messageBundles].sort((a, b) =>
    a.file.localeCompare(b.file),
  );
  for (const bundle of bundles) {
    const count = keyCountByBundle.get(bundle.id) ?? 0;
    if (entryFilter && count === 0) {
      continue;
    }
    pushChild(childrenByParentId, parentSectionId, bundleNode(bundle, count));
  }
}

function bundleNode(bundle: MessageBundleFact, keyCount: number): TreeNode {
  const localeSuffix = bundle.locale ? ` [${bundle.locale}]` : '';
  return {
    id: `tree:messageBundle:${bundle.id}`,
    kind: 'messageBundle',
    label: `${bundle.logicalName}${localeSuffix}`,
    description: String(keyCount),
    tooltip: bundle.file,
    iconId: 'comment',
    location: loc(bundle.file, bundle.provenance.line),
    contextValue: 'jmixMessageBundle',
    bundleId: bundle.id,
    logicalBundleId: logicalMessageBundleId(bundle),
  };
}

/** When every entry belongs to one logical bundle, the Messages section can open that table. */
export function logicalBundleIdForEntries(
  result: ProjectScanResult,
  entryIds: Set<string> | undefined,
): string | undefined {
  if (!entryIds || entryIds.size === 0) {
    return undefined;
  }
  const bundleById = new Map(result.messageBundles.map((bundle) => [bundle.id, bundle]));
  const ids = new Set<string>();
  for (const entry of result.messageEntries) {
    if (!entryIds.has(entry.id)) {
      continue;
    }
    const bundle = bundleById.get(entry.bundleId);
    if (bundle) {
      ids.add(logicalMessageBundleId(bundle));
    }
  }
  if (ids.size !== 1) {
    return undefined;
  }
  return [...ids][0];
}

export function buildMessageEntryLeaves(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  entryIds: Set<string>,
): void {
  const entries = result.messageEntries
    .filter((e) => entryIds.has(e.id))
    .sort((a, b) => a.key.localeCompare(b.key));
  for (const entry of entries) {
    pushChild(childrenByParentId, parentSectionId, {
      id: `tree:messageKey:${entry.id}`,
      kind: 'messageKey',
      label: entry.key,
      description: entry.locale,
      iconId: 'comment-discussion',
      location: loc(entry.file, entry.line),
    });
  }
}

function buildMenuItemSubtree(
  allItems: MenuItemFact[],
  treeParentId: string,
  childrenByParentId: Map<string, TreeNode[]>,
  menuConfigId: string,
  parentItemId: string | undefined,
  idPrefix: string | undefined,
  idScope?: string,
): void {
  const scope = treeIdScope(idScope);
  const sorted = allItems
    .filter(
      (i) => i.menuConfigId === menuConfigId && (i.parentItemId ?? undefined) === parentItemId,
    )
    .sort((a, b) => a.orderIndex - b.orderIndex);
  for (const item of sorted) {
    if (item.menuItemKind === 'separator') {
      pushChild(childrenByParentId, treeParentId, {
        id: `tree:menuItem:${scope}${item.id}`,
        kind: 'menuItem',
        label: '—',
        iconId: 'dash',
      });
      continue;
    }
    const viewHint =
      item.resolvedViewId && idPrefix
        ? displayId(item.resolvedViewId, idPrefix, item.resolvedViewId).label
        : item.resolvedViewId;
    const node: TreeNode = {
      id: `tree:menuItem:${scope}${item.id}`,
      kind: 'menuItem',
      label: item.title ?? item.itemId,
      description: viewHint ? `→ ${viewHint}` : undefined,
      tooltip: item.viewId ? `viewId: ${item.viewId}` : item.itemId,
      iconId: item.resolvedViewId ? 'link' : 'circle-outline',
      location: loc(item.provenance.file, item.provenance.line),
    };
    pushChild(childrenByParentId, treeParentId, node);
    buildMenuItemSubtree(
      allItems,
      node.id,
      childrenByParentId,
      menuConfigId,
      item.itemId,
      idPrefix,
      idScope,
    );
  }
}

export function buildMenuSection(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  itemFilter?: Set<string>,
  idPrefix?: string,
  idScope?: string,
): void {
  const scope = treeIdScope(idScope);
  for (const menu of result.menus) {
    const allItems = result.menuItems.filter((i) => i.menuConfigId === menu.id);
    const items =
      itemFilter === undefined
        ? allItems
        : allItems.filter((i) => itemFilter.has(i.id));
    if (items.length === 0) {
      continue;
    }
    const menuNode: TreeNode = {
      id: `tree:menu:${scope}${menu.id}`,
      kind: 'section',
      label: menu.file.split('/').pop() ?? 'menu.xml',
      tooltip: menu.file,
      iconId: 'list-tree',
      location: loc(menu.file, menu.provenance.line),
    };
    pushChild(childrenByParentId, parentSectionId, menuNode);
    buildMenuItemSubtree(items, menuNode.id, childrenByParentId, menu.id, undefined, idPrefix, idScope);
  }
}

function scanIssueNode(
  id: string,
  item: ScanGap | UnresolvedReference | ScanConflict,
): TreeNode {
  const location =
    item.provenance !== undefined
      ? loc(item.provenance.file, item.provenance.line)
      : 'path' in item && item.path
        ? { file: item.path, line: 1 }
        : undefined;
  const label =
    'symbol' in item && item.symbol
      ? `${item.symbol}: ${item.message}`
      : item.message;
  const severity =
    item.kind === 'duplicate-entity-name' || item.kind === 'duplicate-view-id'
      ? 'error'
      : undefined;
  return {
    id,
    kind: 'diagnostic',
    label,
    tooltip: item.message,
    location,
    contextValue: 'jmixDiagnostic',
    iconId: severity === 'error' ? 'error' : 'warning',
  };
}

export function consistencyFindingNode(finding: DiagnosticFinding): TreeNode {
  return {
    id: `tree:diag:finding:${finding.id}`,
    kind: 'diagnostic',
    label: `${finding.subject}: ${finding.message}`,
    tooltip: `${finding.ruleId} (${finding.status})`,
    location: loc(finding.provenance.file, finding.provenance.line),
    contextValue: 'jmixDiagnostic',
    iconId: finding.status === 'violation' ? 'warning' : 'question',
  };
}

export function buildDiagnosticsSubtree(
  result: ProjectScanResult,
  childrenByParentId: Map<string, TreeNode[]>,
  parentSectionId: string,
  options?: {
    consistencyOnlyEntityId?: string;
    includeScanIssues?: boolean;
    consistencyFindingFilter?: Set<string>;
  },
): void {
  const violations = result.diagnostics.filter((d) => d.status === 'violation');
  const unknowns = result.diagnostics.filter((d) => d.status === 'unknown');
  const entityId = options?.consistencyOnlyEntityId;
  const findingFilter = options?.consistencyFindingFilter;

  const filterFinding = (d: DiagnosticFinding): boolean => {
    if (entityId && d.entityId !== entityId) {
      return false;
    }
    if (findingFilter && !findingFilter.has(d.id)) {
      return false;
    }
    return true;
  };

  const viol = violations.filter(filterFinding);
  const unk = unknowns.filter(filterFinding);

  const parseErrors = result.gaps.filter((g) => g.kind === 'parse-error');
  const otherGaps = result.gaps.filter((g) => g.kind !== 'parse-error');
  const includeScan = options?.includeScanIssues !== false && !entityId;

  const hasConsistency = viol.length > 0 || unk.length > 0;
  const hasScan =
    includeScan &&
    (parseErrors.length > 0 ||
      otherGaps.length > 0 ||
      result.unresolved.length > 0 ||
      result.conflicts.length > 0);

  if (!hasConsistency && !hasScan) {
    return;
  }

  let workParentId = parentSectionId;
  if (parentSectionId === ROOT_ID) {
    const diagSection = section('section:diagnostics', 'Diagnostics', 'warning');
    pushChild(childrenByParentId, parentSectionId, diagSection);
    workParentId = diagSection.id;
  }

  if (hasConsistency) {
    const consSec = section(`${workParentId}:consistency`, 'Consistency', 'checklist');
    pushChild(childrenByParentId, workParentId, consSec);
    if (viol.length > 0) {
      const vSec = section(`${consSec.id}:violations`, 'Violations', 'warning');
      vSec.description = String(viol.length);
      pushChild(childrenByParentId, consSec.id, vSec);
      for (const f of viol) {
        pushChild(childrenByParentId, vSec.id, consistencyFindingNode(f));
      }
    }
    if (unk.length > 0) {
      const uSec = section(`${consSec.id}:unknown`, 'Unknown', 'question');
      uSec.description = String(unk.length);
      pushChild(childrenByParentId, consSec.id, uSec);
      for (const f of unk) {
        pushChild(childrenByParentId, uSec.id, consistencyFindingNode(f));
      }
    }
  }

  if (hasScan) {
    const scanSec = section(`${workParentId}:scan`, 'Parse & references', 'bug');
    pushChild(childrenByParentId, workParentId, scanSec);
    if (parseErrors.length > 0) {
      const pSec = section(`${scanSec.id}:parse`, 'Parse errors');
      pSec.description = String(parseErrors.length);
      pushChild(childrenByParentId, scanSec.id, pSec);
      parseErrors.forEach((g, i) => {
        pushChild(
          childrenByParentId,
          pSec.id,
          scanIssueNode(`tree:diag:parse:${i}`, g),
        );
      });
    }
    if (otherGaps.length > 0) {
      const gSec = section(`${scanSec.id}:gaps`, 'Other gaps');
      gSec.description = String(otherGaps.length);
      pushChild(childrenByParentId, scanSec.id, gSec);
      otherGaps.forEach((g, i) => {
        pushChild(childrenByParentId, gSec.id, scanIssueNode(`tree:diag:gap:${i}`, g));
      });
    }
    if (result.unresolved.length > 0) {
      const uSec = section(`${scanSec.id}:unresolved`, 'Unresolved');
      uSec.description = String(result.unresolved.length);
      pushChild(childrenByParentId, scanSec.id, uSec);
      result.unresolved.forEach((u, i) => {
        pushChild(
          childrenByParentId,
          uSec.id,
          scanIssueNode(`tree:diag:unresolved:${i}`, u),
        );
      });
    }
    if (result.conflicts.length > 0) {
      const cSec = section(`${scanSec.id}:conflicts`, 'Conflicts');
      cSec.description = String(result.conflicts.length);
      pushChild(childrenByParentId, scanSec.id, cSec);
      result.conflicts.forEach((c, i) => {
        pushChild(
          childrenByParentId,
          cSec.id,
          scanIssueNode(`tree:diag:conflict:${i}`, c),
        );
      });
    }
  }
}

export function buildProjectRootNode(result: ProjectScanResult): TreeNode {
  const idPrefix = result.projectProperties?.entityViewPrefix;
  const projectName = result.projectProperties?.projectName.value ?? 'Jmix project';
  const jmixDesc = result.jmix.jmixVersion
    ? `Jmix ${result.jmix.jmixVersion}`
    : 'Jmix project';
  const moduleSuffix =
    result.modules.length > 1 ? ` · ${result.modules.length} modules` : '';
  return {
    id: ROOT_ID,
    kind: 'projectRoot',
    label: projectName,
    description: `${jmixDesc}${moduleSuffix}`,
    tooltip: idPrefix ? `Project ${projectName} (prefix ${idPrefix})` : projectName,
    iconId: 'project',
    contextValue: 'jmixProjectRoot',
  };
}