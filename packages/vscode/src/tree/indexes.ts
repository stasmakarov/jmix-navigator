import type {
  AttributeFact,
  GradleModuleInfo,
  ProjectScanResult,
  RelationFact,
  ViewDataContainerFact,
  ViewFact,
} from '@jmix-navigator/core';

export interface ProjectIndexes {
  moduleById: Map<string, GradleModuleInfo>;
  moduleNameById: Map<string, string>;
  attributesByEntityId: Map<string, AttributeFact[]>;
  relationsByEntityId: Map<string, RelationFact[]>;
  attributeById: Map<string, AttributeFact>;
  viewsByEntityId: Map<string, ViewFact[]>;
  containersByViewId: Map<string, ViewDataContainerFact[]>;
  modulesWithFacts: Set<string>;
}

export function buildProjectIndexes(result: ProjectScanResult): ProjectIndexes {
  const moduleById = new Map(result.modules.map((m) => [m.id, m]));
  const moduleNameById = new Map(result.modules.map((m) => [m.id, m.name]));

  const attributesByEntityId = new Map<string, AttributeFact[]>();
  for (const attr of result.attributes) {
    const list = attributesByEntityId.get(attr.entityId) ?? [];
    list.push(attr);
    attributesByEntityId.set(attr.entityId, list);
  }
  for (const [, list] of attributesByEntityId) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const attributeById = new Map(result.attributes.map((a) => [a.id, a]));

  const relationsByEntityId = new Map<string, RelationFact[]>();
  for (const rel of result.relations) {
    const list = relationsByEntityId.get(rel.entityId) ?? [];
    list.push(rel);
    relationsByEntityId.set(rel.entityId, list);
  }
  for (const [, list] of relationsByEntityId) {
    list.sort((a, b) => a.kind.localeCompare(b.kind));
  }

  const viewsByEntityId = new Map<string, ViewFact[]>();
  for (const dc of result.viewDataContainers) {
    if (!dc.entityId) {
      continue;
    }
    const view = result.views.find((v) => v.viewId === dc.viewId);
    if (!view) {
      continue;
    }
    const list = viewsByEntityId.get(dc.entityId) ?? [];
    if (!list.some((v) => v.id === view.id)) {
      list.push(view);
    }
    viewsByEntityId.set(dc.entityId, list);
  }
  for (const [, list] of viewsByEntityId) {
    list.sort((a, b) => a.viewId.localeCompare(b.viewId));
  }

  const containersByViewId = new Map<string, ViewDataContainerFact[]>();
  for (const dc of result.viewDataContainers) {
    const list = containersByViewId.get(dc.viewId) ?? [];
    list.push(dc);
    containersByViewId.set(dc.viewId, list);
  }
  for (const [, list] of containersByViewId) {
    list.sort((a, b) => a.containerId.localeCompare(b.containerId));
  }

  const modulesWithFacts = new Set<string>();
  for (const e of result.entities) {
    modulesWithFacts.add(e.moduleId);
  }
  for (const e of result.enums) {
    modulesWithFacts.add(e.moduleId);
  }
  for (const v of result.views) {
    modulesWithFacts.add(v.moduleId);
  }

  return {
    moduleById,
    moduleNameById,
    attributesByEntityId,
    relationsByEntityId,
    attributeById,
    viewsByEntityId,
    containersByViewId,
    modulesWithFacts,
  };
}

export function useModuleTags(indexes: ProjectIndexes): boolean {
  return indexes.modulesWithFacts.size > 1;
}

export function moduleTag(
  indexes: ProjectIndexes,
  moduleId: string,
): string | undefined {
  if (!useModuleTags(indexes)) {
    return undefined;
  }
  return `[${indexes.moduleNameById.get(moduleId) ?? moduleId}]`;
}