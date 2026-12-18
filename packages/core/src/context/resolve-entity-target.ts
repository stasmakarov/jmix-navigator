import { detectDominantIdPrefix, stripIdPrefixForDisplay } from '../discovery/id-prefix.js';
import type { EntityFact, Provenance, ProjectScanResult } from '../model/index.js';

export interface EntityContextTargetMatch {
  nodeId: string;
  fqn: string;
  entityName: string;
  provenance: Provenance;
  resolution: 'resolved' | 'ambiguous';
}

export type ResolveEntityContextTargetResult =
  | { status: 'resolved'; entityId: string }
  | { status: 'ambiguous'; matches: EntityContextTargetMatch[] }
  | { status: 'not_found' };

function toMatch(entity: EntityFact, resolution: 'resolved' | 'ambiguous'): EntityContextTargetMatch {
  return {
    nodeId: entity.id,
    fqn: entity.fqn,
    entityName: entity.entityName,
    provenance: entity.provenance,
    resolution,
  };
}

export function resolveEntityContextTarget(
  scan: ProjectScanResult,
  target: string,
): ResolveEntityContextTargetResult {
  const trimmed = target.trim();
  if (!trimmed) {
    return { status: 'not_found' };
  }

  const byId = scan.entities.find((e) => e.id === trimmed);
  if (byId) {
    return { status: 'resolved', entityId: byId.id };
  }

  const byFqn = scan.entities.filter((e) => e.fqn === trimmed);
  if (byFqn.length === 1) {
    return { status: 'resolved', entityId: byFqn[0]!.id };
  }
  if (byFqn.length > 1) {
    return {
      status: 'ambiguous',
      matches: byFqn.map((e) => toMatch(e, 'ambiguous')),
    };
  }

  const dominantPrefix = detectDominantIdPrefix(scan.entities.map((e) => e.entityName));

  const byName = scan.entities.filter((e) => {
    if (e.entityName === trimmed) {
      return true;
    }
    return stripIdPrefixForDisplay(e.entityName, dominantPrefix) === trimmed;
  });

  if (byName.length === 1) {
    return { status: 'resolved', entityId: byName[0]!.id };
  }
  if (byName.length > 1) {
    return {
      status: 'ambiguous',
      matches: byName.map((e) => toMatch(e, 'ambiguous')),
    };
  }

  return { status: 'not_found' };
}