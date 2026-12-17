import type {
  EntityFact,
  EnumFact,
  ProjectScanResult,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
  ViewFact,
} from '@jmix-navigator/core';

import { buildProjectIndexes, moduleTag, type ProjectIndexes } from './indexes.js';
import type { TreeLocation, TreeModel, TreeNode } from './types.js';

const ROOT_ID = 'jmix:root';

function loc(file: string | undefined, line: number | undefined): TreeLocation | undefined {
  if (!file || line === undefined || line < 1) {
    return undefined;
  }
  return { file, line };
}

function section(id: string, label: string): TreeNode {
  return { id, kind: 'section', label };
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

function buildEntitySubtree(
  entity: EntityFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
): void {
  const tag = moduleTag(indexes, entity.moduleId);
  const entityNode: TreeNode = {
    id: `tree:entity:${entity.id}`,
    kind: 'entity',
    entityId: entity.id,
    contextValue: 'jmixEntity',
    label: entity.entityName || entity.fqn,
    description: tag,
    tooltip: `${entityKindLabel(entity)} · ${entity.fqn}`,
    location: loc(entity.javaFile, entity.provenance.line),
  };
  pushChild(childrenByParentId, `section:entities`, entityNode);

  const attrsSection = section(`entity:${entity.id}:attrs`, 'Attributes');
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
        location: loc(attr.provenance.file, attr.provenance.line),
      });
    }
  }

  const relSection = section(`entity:${entity.id}:rels`, 'Relations');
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
        location: loc(rel.provenance.file, rel.provenance.line),
      });
    }
  }

  const viewsSection = section(`entity:${entity.id}:views`, 'Used in Views');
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
      pushChild(childrenByParentId, viewsSection.id, {
        id: `tree:entityView:${entity.id}:${view.id}`,
        kind: 'viewRef',
        label: `${view.viewId}${route}`,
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
        location: loc(val.provenance.file, val.provenance.line),
      });
    }
  }
}

function buildViewSubtree(
  view: ViewFact,
  indexes: ProjectIndexes,
  childrenByParentId: Map<string, TreeNode[]>,
): void {
  const tag = moduleTag(indexes, view.moduleId);
  const viewNode: TreeNode = {
    id: `tree:view:${view.id}`,
    kind: 'view',
    viewId: view.id,
    contextValue: 'jmixView',
    label: view.viewId,
    description: tag,
    tooltip: view.controllerFqn ?? view.descriptorFile,
    location: loc(view.controllerFile ?? view.descriptorFile, view.provenance.line),
  };
  pushChild(childrenByParentId, `section:views`, viewNode);

  if (view.controllerFile) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:controller`,
      kind: 'section',
      label: 'Controller',
      location: loc(view.controllerFile, view.provenance.line),
    });
  }

  if (view.descriptorFile) {
    const descLine = view.descriptorProvenance?.line ?? view.provenance.line;
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:descriptor`,
      kind: 'section',
      label: 'Descriptor XML',
      location: loc(view.descriptorFile, descLine),
    });
  }

  if (view.route) {
    pushChild(childrenByParentId, viewNode.id, {
      id: `view:${view.id}:route`,
      kind: 'route',
      label: `Route: ${view.route}`,
    });
  }

  const dcSection = section(`view:${view.id}:containers`, 'Data Containers');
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
  return {
    id: `tree:diag:${prefix}:${index}`,
    kind,
    label,
    tooltip: item.message,
    location,
    contextValue: 'jmixDiagnostic',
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

  const entitiesSection = section('section:entities', 'Entities');
  const enumsSection = section('section:enums', 'Enums');
  const viewsSection = section('section:views', 'Views');
  roots.push(entitiesSection, enumsSection, viewsSection);

  const sortedEntities = [...result.entities].sort((a, b) =>
    a.fqn.localeCompare(b.fqn),
  );
  for (const entity of sortedEntities) {
    buildEntitySubtree(entity, indexes, childrenByParentId);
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
    buildViewSubtree(view, indexes, childrenByParentId);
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
    const diagSection = section('section:diagnostics', 'Diagnostics');
    roots.push(diagSection);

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