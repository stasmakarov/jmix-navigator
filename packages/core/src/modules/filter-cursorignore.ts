import type { CursorIgnoreRules } from '../context/cursorignore.js';
import { isPathIgnored } from '../context/cursorignore.js';
import { computeModuleCouplings } from './analyze-modules.js';
import { dedupeEvidence } from './module-evidence.js';
import { normalizeWorkspaceRelativePath } from './module-paths.js';
import type {
  ExternalAddonRef,
  ModuleConflict,
  ModuleEvidence,
  ModuleFinding,
  ModuleMapEdge,
  ModuleMapResult,
} from './types.js';

function evidenceFileIgnored(file: string, rules: CursorIgnoreRules): boolean {
  return isPathIgnored(normalizeWorkspaceRelativePath(file), rules);
}

function filterEvidenceList(
  evidence: ModuleEvidence[],
  rules: CursorIgnoreRules,
): ModuleEvidence[] {
  return dedupeEvidence(
    evidence.filter((ev) => !evidenceFileIgnored(ev.file, rules)),
  );
}

function filterEdges(edges: ModuleMapEdge[], rules: CursorIgnoreRules): ModuleMapEdge[] {
  const out: ModuleMapEdge[] = [];
  for (const edge of edges) {
    const evidence = filterEvidenceList(edge.evidence, rules);
    if (evidence.length === 0) {
      continue;
    }
    out.push({ ...edge, evidence });
  }
  out.sort(
    (a, b) =>
      a.kind.localeCompare(b.kind) || a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
  return out;
}

function filterConflicts(conflicts: ModuleConflict[], rules: CursorIgnoreRules): ModuleConflict[] {
  const out: ModuleConflict[] = [];
  for (const conflict of conflicts) {
    const candidates = conflict.candidates
      .map((c) => ({
        ...c,
        evidence: filterEvidenceList(c.evidence, rules),
      }))
      .filter((c) => c.evidence.length > 0);
    const moduleIds = new Set(candidates.map((c) => c.moduleId));
    if (candidates.length < 2 || moduleIds.size < 2) {
      continue;
    }
    out.push({
      ...conflict,
      candidates: candidates.sort((a, b) => a.moduleId.localeCompare(b.moduleId)),
    });
  }
  return out;
}

function filterFindings(findings: ModuleFinding[], rules: CursorIgnoreRules): ModuleFinding[] {
  const out: ModuleFinding[] = [];
  for (const finding of findings) {
    const evidence = filterEvidenceList(finding.evidence, rules);
    if (evidence.length === 0) {
      continue;
    }
    out.push({ ...finding, evidence });
  }
  return out;
}

function filterExternalAddons(
  addons: ExternalAddonRef[],
  rules: CursorIgnoreRules,
): ExternalAddonRef[] {
  const out: ExternalAddonRef[] = [];
  for (const addon of addons) {
    const evidence = filterEvidenceList(addon.evidence, rules);
    if (evidence.length === 0) {
      continue;
    }
    out.push({ ...addon, evidence });
  }
  return out;
}

/** Drop ignored paths from module-map evidence and remove edges/conflicts with no remaining proof. */
export function applyCursorIgnoreToModuleMap(
  map: ModuleMapResult,
  rules: CursorIgnoreRules,
): ModuleMapResult {
  const edges = filterEdges(map.edges, rules);
  const couplings = computeModuleCouplings(edges);
  const conflicts = filterConflicts(map.conflicts, rules);
  const findings = filterFindings(map.findings, rules);
  const externalAddons = filterExternalAddons(map.externalAddons, rules);

  return {
    ...map,
    edges,
    couplings,
    conflicts,
    findings,
    externalAddons,
  };
}