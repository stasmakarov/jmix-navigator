import {
  SCHEMA_VERSION,
  analyzeModuleMap,
  renderModuleMapMermaid,
  type ModuleConflict,
  type ModuleCoupling,
  type ModuleMapEdge,
  type ModuleMapResult,
  type ModuleFinding,
  type ExternalAddonRef,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';

export interface GetModuleMapInput {
  collapseStarters?: boolean;
  includeMermaid?: boolean;
  includeEvidence?: boolean;
}

export type GetModuleMapData = Omit<ModuleMapResult, never> & {
  mermaid?: string;
};

function stripEvidence<T extends { evidence: unknown[] }>(items: T[]): T[] {
  return items.map((item) => ({ ...item, evidence: [] }));
}

function stripModuleMapEvidence(map: ModuleMapResult): ModuleMapResult {
  return {
    ...map,
    edges: map.edges.map((edge: ModuleMapEdge) => ({ ...edge, evidence: [] })),
    couplings: map.couplings.map((c: ModuleCoupling) => ({ ...c, evidence: [] })),
    conflicts: map.conflicts.map((conflict: ModuleConflict) => ({
      ...conflict,
      candidates: conflict.candidates.map((c) => ({ ...c, evidence: [] })),
    })),
    findings: map.findings.map((f: ModuleFinding) => ({ ...f, evidence: [] })),
    externalAddons: stripEvidence(map.externalAddons as ExternalAddonRef[]),
  };
}

export async function runGetModuleMap(
  snapshotView: SnapshotView,
  input: GetModuleMapInput,
  workspaceRoot: string,
) {
  const collapseStarters = input.collapseStarters === true;
  const includeMermaid = input.includeMermaid !== false;
  const includeEvidence = input.includeEvidence !== false;

  const map = await analyzeModuleMap(workspaceRoot, { respectCursorIgnore: true });
  const shaped = includeEvidence ? map : stripModuleMapEvidence(map);

  const data: GetModuleMapData = { ...shaped };
  if (includeMermaid) {
    data.mermaid = renderModuleMapMermaid(map, { collapseStarters });
  }

  const moduleCount = map.modules.length;
  const edgeCount = map.edges.length;
  const conflictCount = map.conflicts.length;
  const findingCount = map.findings.length;

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  return mcpToolSuccess(
    envelope,
    `get_module_map: ${moduleCount} module(s), ${edgeCount} edge(s), ${conflictCount} conflict(s), ${findingCount} finding(s)`,
    workspaceRoot,
  );
}