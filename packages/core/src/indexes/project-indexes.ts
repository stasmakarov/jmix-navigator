import type {
  AttributeFact,
  BeanFact,
  DataRepositoryFact,
  EntityFact,
  GradleModuleInfo,
  ProjectScanResult,
  RelationFact,
  ViewDataContainerFact,
  ViewFact,
} from '@jmix-navigator/core';

export interface ProjectIndexes {
  moduleById: Map<string, GradleModuleInfo>;
  moduleNameById: Map<string, string>;
  entityById: Map<string, EntityFact>;
  entityByFqn: Map<string, EntityFact>;
  attributesByEntityId: Map<string, AttributeFact[]>;
  relationsByEntityId: Map<string, RelationFact[]>;
  incomingRelationsByEntityId: Map<string, RelationFact[]>;
  attributeById: Map<string, AttributeFact>;
  viewsByEntityId: Map<string, ViewFact[]>;
  dataRepositoriesByEntityId: Map<string, DataRepositoryFact[]>;
  beansByEntityId: Map<string, BeanFact[]>;
  containersByViewId: Map<string, ViewDataContainerFact[]>;
  modulesWithFacts: Set<string>;
}

export function buildProjectIndexes(result: ProjectScanResult): ProjectIndexes {
  const moduleById = new Map(result.modules.map((m) => [m.id, m]));
  const moduleNameById = new Map(result.modules.map((m) => [m.id, m.name]));

  const entityById = new Map(result.entities.map((e) => [e.id, e]));
  const entityByFqn = new Map(result.entities.map((e) => [e.fqn, e]));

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
  const incomingRelationsByEntityId = new Map<string, RelationFact[]>();
  for (const rel of result.relations) {
    const outList = relationsByEntityId.get(rel.entityId) ?? [];
    outList.push(rel);
    relationsByEntityId.set(rel.entityId, outList);

    const targetFqn = rel.targetEntityFqn;
    if (targetFqn) {
      const target = entityByFqn.get(targetFqn);
      if (target) {
        const inList = incomingRelationsByEntityId.get(target.id) ?? [];
        inList.push(rel);
        incomingRelationsByEntityId.set(target.id, inList);
      }
    }
  }
  for (const [, list] of relationsByEntityId) {
    list.sort((a, b) => a.kind.localeCompare(b.kind));
  }
  for (const [, list] of incomingRelationsByEntityId) {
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

  const dataRepositoriesByEntityId = new Map<string, DataRepositoryFact[]>();
  for (const repo of result.dataRepositories) {
    if (!repo.entityId) {
      continue;
    }
    const list = dataRepositoriesByEntityId.get(repo.entityId) ?? [];
    list.push(repo);
    dataRepositoriesByEntityId.set(repo.entityId, list);
  }
  for (const [, list] of dataRepositoriesByEntityId) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  const beansByEntityId = new Map<string, BeanFact[]>();
  for (const bean of result.beans) {
    for (const entityId of bean.referencedEntityIds) {
      const list = beansByEntityId.get(entityId) ?? [];
      list.push(bean);
      beansByEntityId.set(entityId, list);
    }
  }
  for (const [, list] of beansByEntityId) {
    list.sort((a, b) => a.name.localeCompare(b.name));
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
    entityById,
    entityByFqn,
    attributesByEntityId,
    relationsByEntityId,
    incomingRelationsByEntityId,
    attributeById,
    viewsByEntityId,
    dataRepositoriesByEntityId,
    beansByEntityId,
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