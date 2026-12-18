import type { Provenance, ProjectScanResult, ViewFact } from '../model/index.js';

export interface ViewContextTargetMatch {
  nodeId: string;
  viewId: string;
  provenance: Provenance;
  resolution: 'resolved' | 'ambiguous';
}

export type ResolveViewContextTargetResult =
  | { status: 'resolved'; viewNodeId: string }
  | { status: 'ambiguous'; matches: ViewContextTargetMatch[] }
  | { status: 'not_found' };

function toMatch(view: ViewFact, resolution: 'resolved' | 'ambiguous'): ViewContextTargetMatch {
  return {
    nodeId: view.id,
    viewId: view.viewId,
    provenance: view.provenance,
    resolution,
  };
}

function candidatesForTarget(scan: ProjectScanResult, target: string): ViewFact[] {
  const trimmed = target.trim();
  if (!trimmed) {
    return [];
  }

  const byNodeId = scan.views.filter((v) => v.id === trimmed);
  if (byNodeId.length > 0) {
    return byNodeId;
  }

  return scan.views.filter((v) => v.viewId === trimmed);
}

export function resolveViewContextTarget(
  scan: ProjectScanResult,
  target: string,
): ResolveViewContextTargetResult {
  const matches = candidatesForTarget(scan, target);
  if (matches.length === 0) {
    return { status: 'not_found' };
  }
  if (matches.length === 1) {
    return { status: 'resolved', viewNodeId: matches[0]!.id };
  }
  return {
    status: 'ambiguous',
    matches: matches.map((v) => toMatch(v, 'ambiguous')),
  };
}