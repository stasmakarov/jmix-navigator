import type { ProvenanceConfidence, ViewDataContainerFact, ViewFact } from '../model/index.js';
import type { ProjectIndexes } from '../indexes/project-indexes.js';

export type EntityViewRelationKind = 'list' | 'detail' | 'read' | 'lookup' | 'uses';

export interface EntityViewRelationClassification {
  relationKind: EntityViewRelationKind;
  /** True when the controller has `@LookupComponent` (list views often do). */
  lookup: boolean;
  evidence: string[];
  provenance: ProvenanceConfidence;
}

function mergeConfidence(current: ProvenanceConfidence, next: ProvenanceConfidence): ProvenanceConfidence {
  if (current === 'explicit' || next === 'explicit') {
    return 'explicit';
  }
  if (current === 'derived' || next === 'derived') {
    return 'derived';
  }
  return 'heuristic';
}

function containersForEntity(
  indexes: ProjectIndexes,
  view: ViewFact,
  entityId: string,
): ViewDataContainerFact[] {
  return (indexes.containersByViewId.get(view.viewId) ?? []).filter((dc) => dc.entityId === entityId);
}

function containerEvidence(dc: ViewDataContainerFact): string {
  if (dc.property) {
    return `data container <${dc.containerKind} id="${dc.containerId}" property="${dc.property}">`;
  }
  return `data container <${dc.containerKind} id="${dc.containerId}">`;
}

/** View's own edited/list entity (hint, edited container, or lookup grid container). */
export function resolveViewPrimaryEntityId(
  indexes: ProjectIndexes,
  view: ViewFact,
): string | undefined {
  if (view.entityHintFqn) {
    const entity = indexes.entityByFqn.get(view.entityHintFqn);
    if (entity) {
      return entity.id;
    }
  }
  if (view.lookupComponentId) {
    const containers = indexes.containersByViewId.get(view.viewId) ?? [];
    const linked = containers.find((dc) => dc.containerId === view.lookupComponentId);
    if (linked?.entityId) {
      return linked.entityId;
    }
  }
  return undefined;
}

function relationKindFromKeylessContainers(
  containers: ViewDataContainerFact[],
): EntityViewRelationKind | undefined {
  const keyless = containers.filter((dc) => !dc.property);
  if (keyless.some((dc) => dc.containerKind === 'collection')) {
    return 'list';
  }
  if (keyless.some((dc) => dc.containerKind === 'instance')) {
    return 'detail';
  }
  return undefined;
}

export function classifyEntityViewRelation(
  indexes: ProjectIndexes,
  view: ViewFact,
  entityId: string,
): EntityViewRelationClassification {
  const entity = indexes.entityById.get(entityId);
  const entityFqn = entity?.fqn;
  const primaryEntityId = resolveViewPrimaryEntityId(indexes, view);
  const isOwnEntity = primaryEntityId === entityId;
  const dcs = containersForEntity(indexes, view, entityId);

  const evidence: string[] = [];
  let provenance: ProvenanceConfidence = 'heuristic';
  let relationKind: EntityViewRelationKind = 'uses';
  let lookup = false;

  for (const dc of dcs) {
    provenance = mergeConfidence(provenance, dc.provenance.confidence);
    evidence.push(containerEvidence(dc));
  }

  if (!isOwnEntity) {
    if (evidence.length === 0 && view.controllerFqn) {
      evidence.push(view.controllerFqn);
    }
    return { relationKind: 'uses', lookup: false, evidence, provenance };
  }

  provenance = mergeConfidence(provenance, view.provenance.confidence);

  if (view.standardViewKind) {
    relationKind = view.standardViewKind;
    if (view.standardViewKind === 'list') {
      evidence.push('extends StandardListView<Entity>');
    } else if (view.standardViewKind === 'detail') {
      evidence.push('extends StandardDetailView<Entity>');
    } else {
      evidence.push('extends StandardReadView<Entity>');
    }
  } else {
    const fromContainers = relationKindFromKeylessContainers(dcs);
    if (fromContainers) {
      relationKind = fromContainers;
    } else if (entityFqn && view.entityHintFqn === entityFqn) {
      evidence.push(`entity hint ${entityFqn}`);
      if (view.viewId.endsWith('.list')) {
        relationKind = 'list';
        provenance = mergeConfidence(provenance, 'derived');
      } else if (view.viewId.endsWith('.detail')) {
        relationKind = 'detail';
        provenance = mergeConfidence(provenance, 'derived');
      } else if (view.viewId.endsWith('.read')) {
        relationKind = 'read';
        provenance = mergeConfidence(provenance, 'derived');
      }
    }
  }

  if (view.lookupComponentId) {
    lookup = true;
    evidence.push(`@LookupComponent("${view.lookupComponentId}")`);
    if (view.standardViewKind !== 'list' && relationKind === 'list') {
      relationKind = 'lookup';
    } else if (view.standardViewKind !== 'list' && relationKind === 'uses' && dcs.length > 0) {
      relationKind = 'lookup';
    }
  }

  if (view.route) {
    evidence.push(`@Route("${view.route}")`);
  }

  if (evidence.length === 0 && view.controllerFqn) {
    evidence.push(view.controllerFqn);
  }

  return { relationKind, lookup, evidence, provenance };
}