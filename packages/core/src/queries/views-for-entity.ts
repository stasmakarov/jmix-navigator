import { buildProjectIndexes } from '../indexes/project-indexes.js';
import {
  classifyEntityViewRelation,
  type EntityViewRelationKind,
} from '../linking/entity-view-relation.js';
import type { ProvenanceConfidence, ProjectScanResult } from '../model/index.js';
import { toProvenanceRef } from '../context/provenance-ref.js';
import type { ProvenanceRef } from '../context/entity-card-types.js';
import { graphProvenanceFromProvenance } from '../graph/provenance.js';
import type { GraphProvenance } from '../graph/types.js';

export interface ViewsForEntityRow {
  viewNodeId: string;
  viewId: string;
  controllerFqn?: string;
  controllerClass?: string;
  controllerSource: ProvenanceRef;
  descriptorPath?: string;
  descriptorFile?: string;
  descriptorProvenance?: ProvenanceRef;
  route?: string;
  relationKind: EntityViewRelationKind;
  lookup: boolean;
  evidence: string[];
  provenance: ProvenanceConfidence;
  linkProvenance: GraphProvenance;
}

export interface ListViewsForEntityResult {
  entityId: string;
  matchCount: number;
  views: ViewsForEntityRow[];
  truncated: boolean;
}

export interface ListViewsForEntityOptions {
  limit?: number;
}

export function listViewsForEntity(
  result: ProjectScanResult,
  entityId: string,
  options?: ListViewsForEntityOptions,
): ListViewsForEntityResult {
  const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
  const indexes = buildProjectIndexes(result);
  const viewFacts = indexes.viewsByEntityId.get(entityId) ?? [];
  const sorted = [...viewFacts].sort((a, b) => a.viewId.localeCompare(b.viewId));

  const truncated = sorted.length > limit;
  const slice = sorted.slice(0, limit);

  const views: ViewsForEntityRow[] = slice.map((view) => {
    const { relationKind, lookup, evidence, provenance } = classifyEntityViewRelation(
      indexes,
      view,
      entityId,
    );
    const primaryDc = (indexes.containersByViewId.get(view.viewId) ?? []).find(
      (dc) => dc.entityId === entityId,
    );
    const linkProvSource = primaryDc?.provenance ?? view.provenance;
    return {
      viewNodeId: view.id,
      viewId: view.viewId,
      controllerFqn: view.controllerFqn,
      controllerClass: view.controllerClassName ?? view.controllerFqn?.split('.').pop(),
      controllerSource: toProvenanceRef(view.provenance),
      descriptorPath: view.descriptorPath,
      descriptorFile: view.descriptorFile,
      descriptorProvenance: view.descriptorProvenance
        ? toProvenanceRef(view.descriptorProvenance)
        : undefined,
      route: view.route,
      relationKind,
      lookup,
      evidence,
      provenance,
      linkProvenance: graphProvenanceFromProvenance(
        linkProvSource,
        'linking/entity-view-relation',
        'resolved',
      ),
    };
  });

  return {
    entityId,
    matchCount: sorted.length,
    views,
    truncated,
  };
}