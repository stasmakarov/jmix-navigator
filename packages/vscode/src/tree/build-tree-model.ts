import {
  stripIdPrefixForDisplay,
  type EntityFact,
  type EnumFact,
  type ProjectScanResult,
  type ScanConflict,
  type ScanGap,
  type UnresolvedReference,
  type ViewFact,
} from '@jmix-navigator/core';

import { buildProjectIndexes, moduleTag, type ProjectIndexes } from './indexes.js';
import type { TreeLocation, TreeModel, TreeNode } from './types.js';

const ROOT_ID = 'jmix:project-root';

function loc(file: string | undefined, line: number | undefined): TreeLocation | undefined {
  if (!file || line === undefined || line < 1) {
    return undefined;
  }
  return { file, line };
}

function section(id: string, label: string, iconId?: string): TreeNode {
  return { id, kind: 'section', label, iconId };
}

function pushChild(map: Map<string, TreeNode[]>, parentId: string, node: TreeNode): void {
  const list = map.get(parentId) ?? [];
  list.push(node);
  map.set(parentId, list);
}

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

function displayId(
  raw: string,
  dominantPrefix: string | undefined,
  fullForTooltip: string,
): { label: string; tooltip: string } {
  return {
    label: stripIdPrefixForDisplay(raw, dominantPrefix),
    tooltip: fullForTooltip,
  };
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
  const p = result.jmix.provenance.find((x) => x.confidence === 'explicit') ??
    result.jmix.provenance[0];
  return p ? loc(p.file, p.line) : undefined;
}

function buildProjectPropertiesSubtree(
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

  if (pp?.jmixDependencies && pp.jmixDependencies.length > 0) {
    const depSection = section(
      'prop:addons',
      `Add-ons (${pp.jmixDependencies.length})`,
      'extensions',
    );
    pushChild(childrenByParentId, sectionId, depSection);
    for (const d of pp.jmixDependencies) {
      pushChild(childrenByParentId, depSection.id, {
        id: `prop:dep:${d.id}`,
        kind: 'property',
        label: d.coordinate,
        location: loc(d.provenance?.file, d.provenance?.line),
        iconId: 'extensions',
      });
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

function buildEntitySubtree(
  entity: EntityFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  idPrefix: string | undefined,
): void {
  const tag = moduleTag(indexes, entity.moduleId);
  const { label, tooltip } = displayId(
    entity.entityName || entity.fqn,
    idPrefix,
    `${entityKindLabel(entity)} · ${entity.fqn}`,
  );
  const entityNode: TreeNode = {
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
  pushChild(childrenByParentId, `section:entities`, entityNode);

  const attrsSection = section(`entity:${entity.id}:attrs`, 'Attributes', 'symbol-field');
  pushChild(childrenByParentId, entityNode.id, attrsSection);

  const attributes = indexes.attributesByEntityId.get(entity.id) ?? [];
  if (attributes.length === 0) {
    pushChild(childrenByParentId, attrsSection.id, {
      id: `entity:${entity.id}:attrs:empty`,
      kind: 'message',
      label: '(none)',
    });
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

  const relSection = section(`entity:${entity.id}:rels`, 'Relations', 'references');
  pushChild(childrenByParentId, entityNode.id, relSection);
  const relations = indexes.relationsByEntityId.get(entity.id) ?? [];
  if (relations.length === 0) {
    pushChild(childrenByParentId, relSection.id, {
      id: `entity:${entity.id}:rels:empty`,
      kind: 'message',
      label: '(none)',
    });
  } else {
    for (const rel of relations) {
      const attr = indexes.attributeById.get(rel.attributeId);
      const name = attr?.name ?? rel.attributeId;
      const parts = [rel.kind.replace(/_/g, ' '), rel.targetEntityFqn ?? rel.targetEntityRef ?? '?'];
      if (rel.mappedBy) {
        parts.push(`mappedBy=${rel.mappedBy}`);
      }
      if (rel.composition) {
        parts.push('composition');
      }
      pushChild(childrenByParentId, relSection.id, {
        id: `tree:relation:${rel.id}`,
        kind: 'relation',
        label: `${name} → ${parts.join(', ')}`,
        iconId: 'references',
        location: loc(rel.provenance.file, rel.provenance.line),
      });
    }
  }

  const viewsSection = section(`entity:${entity.id}:views`, 'Used in Views', 'link');
  pushChild(childrenByParentId, entityNode.id, viewsSection);
  const views = indexes.viewsByEntityId.get(entity.id) ?? [];
  if (views.length === 0) {
    pushChild(childrenByParentId, viewsSection.id, {
      id: `entity:${entity.id}:views:empty`,
      kind: 'message',
      label: '(none)',
    });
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

function buildEnumSubtree(
  en: EnumFact,
  result: ProjectScanResult,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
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
  pushChild(childrenByParentId, `section:enums`, enumNode);

  const values = result.enumValues.filter((v) => v.enumId === en.id);
  if (values.length === 0) {
    pushChild(childrenByParentId, enumNode.id, {
      id: `enum:${en.id}:values:empty`,
      kind: 'message',
      label: '(no constants)',
    });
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

function buildViewSubtree(
  view: ViewFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
  idPrefix: string | undefined,
): void {
  const tag = moduleTag(indexes, view.moduleId);
  const { label, tooltip } = displayId(view.viewId, idPrefix, view.controllerFqn ?? view.viewId);
  const viewNode: TreeNode = {
    id: `tree:view:${view.id}`,
    kind: 'view',
    viewId: view.id,
    contextValue: 'jmixView',
    label,
    description: tag,
    tooltip,
    iconId: 'window',
    location: loc(view.controllerFile ?? view.descriptorFile, view.provenance.line),
  };
  pushChild(childrenByParentId, `section:views`, viewNode);

  if (view.controllerFile) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:controller`,
      kind: 'sourceFile',
      label: 'Controller',
      iconId: 'file-code',
      location: loc(view.controllerFile, view.provenance.line),
    });
  }

  if (view.descriptorFile) {
    const descLine = view.descriptorProvenance?.line ?? view.provenance.line;
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:descriptor`,
      kind: 'sourceFile',
      label: 'Descriptor XML',
      iconId: 'code',
      location: loc(view.descriptorFile, descLine),
    });
  }

  if (view.route) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:route`,
      kind: 'route',
      label: `Route: ${view.route}`,
      iconId: 'link',
    });
  }

  const dcSection = section(`view:${view.id}:containers`, 'Data Containers', 'layers');
  pushChild(childrenByParentId, viewNode.id, dcSection);
  const containers = indexes.containersByViewId.get(view.id) ?? [];
  if (containers.length === 0) {
    pushChild(childrenByParentId, dcSection.id, {
      id: `view:${view.id}:containers:empty`,
      kind: 'message',
      label: '(none)',
    });
  } else {
    for (const dc of containers) {
      const entityPart = dc.entityFqn ? ` → ${dc.entityFqn}` : '';
      pushChild(childrenByParentId, dcSection.id, {
        id: `tree:container:${dc.id}`,
        kind: 'container',
        label: `${dc.containerId} (${dc.containerKind})${entityPart}`,
        iconId: 'layers',
        location: loc(dc.descriptorFile, dc.provenance.line),
      });
    }
  }
}

function diagnosticNode(
  prefix: string,
  index: number,
  item: ScanGap | UnresolvedReference | ScanConflict,
  kind: TreeNode['kind'],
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
    id: `tree:diag:${prefix}:${index}`,
    kind,
    label,
    tooltip: item.message,
    location,
    contextValue: 'jmixDiagnostic',
    iconId: severity === 'error' ? 'error' : 'warning',
  };
}

export function buildTreeModel(result: ProjectScanResult): TreeModel {
  const childrenByParentId = new Map<string, TreeNode[]>();
  const roots: TreeNode[] = [];

  if (!result.jmix.isJmixProject) {
    roots.push({
      id: 'jmix:not-jmix',
      kind: 'message',
      label: 'Not a Jmix project (no io.jmix Gradle plugin detected)',
    });
    return { roots, childrenByParentId };
  }

  const indexes = buildProjectIndexes(result);
  const idPrefix = result.projectProperties?.entityViewPrefix;

  const projectName = result.projectProperties?.projectName.value ?? 'Jmix project';
  const jmixDesc = result.jmix.jmixVersion
    ? `Jmix ${result.jmix.jmixVersion}`
    : 'Jmix project';
  const moduleSuffix =
    result.modules.length > 1 ? ` · ${result.modules.length} modules` : '';
  const projectRoot: TreeNode = {
    id: ROOT_ID,
    kind: 'projectRoot',
    label: projectName,
    description: `${jmixDesc}${moduleSuffix}`,
    tooltip: idPrefix ? `Project ${projectName} (prefix ${idPrefix})` : projectName,
    iconId: 'project',
    contextValue: 'jmixProjectRoot',
  };
  roots.push(projectRoot);

  buildProjectPropertiesSubtree(result, childrenByParentId);

  const nEnt = result.entities.length;
  const entitiesSection = section('section:entities', 'Entities', 'database');
  entitiesSection.description = String(nEnt);
  pushChild(childrenByParentId, ROOT_ID, entitiesSection);

  const nEnum = result.enums.length;
  const enumsSection = section('section:enums', 'Enums', 'symbol-enum');
  enumsSection.description = String(nEnum);
  pushChild(childrenByParentId, ROOT_ID, enumsSection);

  const nView = result.views.length;
  const viewsSection = section('section:views', 'Views', 'browser');
  viewsSection.description = String(nView);
  pushChild(childrenByParentId, ROOT_ID, viewsSection);

  const sortedEntities = [...result.entities].sort((a, b) =>
    a.fqn.localeCompare(b.fqn),
  );
  for (const entity of sortedEntities) {
    buildEntitySubtree(entity, indexes, childrenByParentId, idPrefix);
  }
  if (sortedEntities.length === 0) {
    pushChild(childrenByParentId, entitiesSection.id, {
      id: 'section:entities:empty',
      kind: 'message',
      label: '(none)',
    });
  }

  const sortedEnums = [...result.enums].sort((a, b) => a.fqn.localeCompare(b.fqn));
  for (const en of sortedEnums) {
    buildEnumSubtree(en, result, indexes, childrenByParentId);
  }
  if (sortedEnums.length === 0) {
    pushChild(childrenByParentId, enumsSection.id, {
      id: 'section:enums:empty',
      kind: 'message',
      label: '(none)',
    });
  }

  const sortedViews = [...result.views].sort((a, b) => a.viewId.localeCompare(b.viewId));
  for (const view of sortedViews) {
    buildViewSubtree(view, indexes, childrenByParentId, idPrefix);
  }
  if (sortedViews.length === 0) {
    pushChild(childrenByParentId, viewsSection.id, {
      id: 'section:views:empty',
      kind: 'message',
      label: '(none)',
    });
  }

  const hasDiagnostics =
    result.gaps.length > 0 ||
    result.unresolved.length > 0 ||
    result.conflicts.length > 0;
  if (hasDiagnostics) {
    const diagSection = section('section:diagnostics', 'Diagnostics', 'warning');
    pushChild(childrenByParentId, ROOT_ID, diagSection);

    if (result.gaps.length > 0) {
      const gapsSec = section('diag:gaps', 'Gaps');
      pushChild(childrenByParentId, diagSection.id, gapsSec);
      result.gaps.forEach((g, i) => {
        pushChild(
          childrenByParentId,
          gapsSec.id,
          diagnosticNode('gap', i, g, 'diagnostic'),
        );
      });
    }
    if (result.unresolved.length > 0) {
      const unresSec = section('diag:unresolved', 'Unresolved');
      pushChild(childrenByParentId, diagSection.id, unresSec);
      result.unresolved.forEach((u, i) => {
        pushChild(
          childrenByParentId,
          unresSec.id,
          diagnosticNode('unresolved', i, u, 'diagnostic'),
        );
      });
    }
    if (result.conflicts.length > 0) {
      const confSec = section('diag:conflicts', 'Conflicts');
      pushChild(childrenByParentId, diagSection.id, confSec);
      result.conflicts.forEach((c, i) => {
        pushChild(
          childrenByParentId,
          confSec.id,
          diagnosticNode('conflict', i, c, 'diagnostic'),
        );
      });
    }
  }

  return { roots, childrenByParentId };
}

/** Flat lookup: node id → node (including roots and all descendants). */
export function indexTreeNodes(model: TreeModel): Map<string, TreeNode> {
  const byId = new Map<string, TreeNode>();
  for (const root of model.roots) {
    byId.set(root.id, root);
  }
  for (const children of model.childrenByParentId.values()) {
    for (const child of children) {
      byId.set(child.id, child);
    }
  }
  return byId;
}

export { ROOT_ID };