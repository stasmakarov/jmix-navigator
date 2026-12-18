import type { ProvenanceConfidence, ViewDataContainerFact, ViewFact } from '../model/index.js';
import type { ProjectIndexes } from '../indexes/project-indexes.js';

export type EntityViewRelationKind = 'list' | 'detail' | 'read' | 'lookup' | 'uses';

export interface EntityViewRelationClassification {
  relationKind: EntityViewRelationKind;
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

export function classifyEntityViewRelation(
  indexes: ProjectIndexes,
  view: ViewFact,
  entityId: string,
): EntityViewRelationClassification {
  const entity = indexes.entityById.get(entityId);
  const entityFqn = entity?.fqn;
  const dcs = containersForEntity(indexes, view, entityId);
  const evidence: string[] = [];
  let provenance: ProvenanceConfidence = 'heuristic';
  let relationKind: EntityViewRelationKind = 'uses';

  for (const dc of dcs) {
    provenance = mergeConfidence(provenance, dc.provenance.confidence);
    if (dc.containerKind === 'collection' && !dc.property) {
      relationKind = 'list';
      evidence.push(`data container <collection id="${dc.containerId}">`);
    } else if (dc.containerKind === 'instance' && !dc.property) {
      relationKind = 'detail';
      evidence.push(`data container <instance id="${dc.containerId}">`);
    } else if (dc.property) {
      if (relationKind !== 'list' && relationKind !== 'detail') {
        relationKind = 'uses';
      }
      evidence.push(
        `data container <${dc.containerKind} id="${dc.containerId}" property="${dc.property}">`,
      );
    } else {
      evidence.push(`data container <${dc.containerKind} id="${dc.containerId}">`);
    }
  }

  if (view.lookupComponentId) {
    provenance = mergeConfidence(provenance, view.provenance.confidence);
    evidence.push(`@LookupComponent("${view.lookupComponentId}")`);
    if (relationKind === 'list') {
      relationKind = 'lookup';
    }
  }

  if (view.route) {
    provenance = mergeConfidence(provenance, view.provenance.confidence);
    evidence.push(`@Route("${view.route}")`);
  }

  if (entityFqn && view.entityHintFqn === entityFqn) {
    provenance = mergeConfidence(provenance, view.provenance.confidence);
    if (view.standardViewKind === 'list') {
      evidence.push('extends StandardListView<Entity>');
      if (relationKind === 'uses') {
        relationKind = 'list';
      }
    } else if (view.standardViewKind === 'detail') {
      evidence.push('extends StandardDetailView<Entity>');
      if (relationKind === 'uses') {
        relationKind = 'detail';
      }
    } else if (view.standardViewKind === 'read') {
      evidence.push('extends StandardReadView<Entity>');
      if (relationKind === 'uses') {
        relationKind = 'read';
      }
    } else {
      evidence.push(`entity hint ${entityFqn}`);
    }
  }

  if (dcs.length === 0 && view.entityHintFqn && entityFqn && view.entityHintFqn === entityFqn) {
    if (view.standardViewKind) {
      relationKind = view.standardViewKind;
    } else if (view.viewId.endsWith('.list')) {
      relationKind = 'list';
      provenance = 'derived';
    } else if (view.viewId.endsWith('.detail')) {
      relationKind = 'detail';
      provenance = 'derived';
    }
  }

  if (evidence.length === 0 && view.controllerFqn) {
    evidence.push(view.controllerFqn);
  }

  return { relationKind, evidence, provenance };
}