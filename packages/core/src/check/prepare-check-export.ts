import type {
  DiagnosticFinding,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
} from '../model/issues.js';
import type { Provenance } from '../model/provenance.js';

import { isPathIgnored, loadCursorIgnoreRules, type CursorIgnoreRules } from '../context/cursorignore.js';
import { maskSecretsInString } from '../context/secret-masking.js';

function pathAllowed(file: string | undefined, rules: CursorIgnoreRules | null | undefined): boolean {
  if (!file) {
    return true;
  }
  if (!rules) {
    return true;
  }
  return !isPathIgnored(file, rules);
}

function maskFinding(finding: DiagnosticFinding): DiagnosticFinding {
  return {
    ...finding,
    subject: maskSecretsInString(finding.subject),
    message: maskSecretsInString(finding.message),
    provenance: maskProvenance(finding.provenance),
  };
}

function maskProvenance(p: Provenance): Provenance {
  return {
    ...p,
    file: maskSecretsInString(p.file),
  };
}

function maskGap(gap: ScanGap): ScanGap {
  return {
    ...gap,
    message: maskSecretsInString(gap.message),
    path: gap.path ? maskSecretsInString(gap.path) : gap.path,
    provenance: gap.provenance ? maskProvenance(gap.provenance) : gap.provenance,
  };
}

function maskUnresolved(ref: UnresolvedReference): UnresolvedReference {
  return {
    ...ref,
    message: maskSecretsInString(ref.message),
    symbol: ref.symbol ? maskSecretsInString(ref.symbol) : ref.symbol,
    fromPath: ref.fromPath ? maskSecretsInString(ref.fromPath) : ref.fromPath,
    provenance: ref.provenance ? maskProvenance(ref.provenance) : ref.provenance,
  };
}

function maskConflict(conflict: ScanConflict): ScanConflict {
  return {
    ...conflict,
    message: maskSecretsInString(conflict.message),
    symbol: maskSecretsInString(conflict.symbol),
    provenance: conflict.provenance ? maskProvenance(conflict.provenance) : conflict.provenance,
  };
}

export function filterDiagnosticFindingsForExport(
  findings: DiagnosticFinding[],
  workspaceRoot?: string,
): { items: DiagnosticFinding[]; excludedPathCount: number; excludedFindingCount: number } {
  const rules = workspaceRoot ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const excluded = new Set<string>();
  const items: DiagnosticFinding[] = [];
  let excludedFindingCount = 0;

  for (const raw of findings) {
    const file = raw.provenance?.file;
    if (!pathAllowed(file, rules)) {
      excludedFindingCount++;
      if (file) {
        excluded.add(file);
      }
      continue;
    }
    items.push(maskFinding(raw));
  }

  return { items, excludedPathCount: excluded.size, excludedFindingCount };
}

export function filterScanGapsForExport(
  gaps: ScanGap[],
  workspaceRoot?: string,
): { items: ScanGap[]; excludedPathCount: number; excludedFindingCount: number } {
  const rules = workspaceRoot ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const excluded = new Set<string>();
  const items: ScanGap[] = [];
  let excludedFindingCount = 0;

  for (const raw of gaps) {
    const file = raw.path ?? raw.provenance?.file;
    if (!pathAllowed(file, rules)) {
      excludedFindingCount++;
      if (file) {
        excluded.add(file);
      }
      continue;
    }
    items.push(maskGap(raw));
  }

  return { items, excludedPathCount: excluded.size, excludedFindingCount };
}

export function filterUnresolvedForExport(
  unresolved: UnresolvedReference[],
  workspaceRoot?: string,
): { items: UnresolvedReference[]; excludedPathCount: number; excludedFindingCount: number } {
  const rules = workspaceRoot ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const excluded = new Set<string>();
  const items: UnresolvedReference[] = [];
  let excludedFindingCount = 0;

  for (const raw of unresolved) {
    const file = raw.fromPath ?? raw.provenance?.file;
    if (!pathAllowed(file, rules)) {
      excludedFindingCount++;
      if (file) {
        excluded.add(file);
      }
      continue;
    }
    items.push(maskUnresolved(raw));
  }

  return { items, excludedPathCount: excluded.size, excludedFindingCount };
}

export function filterConflictsForExport(
  conflicts: ScanConflict[],
  workspaceRoot?: string,
): { items: ScanConflict[]; excludedPathCount: number; excludedFindingCount: number } {
  const rules = workspaceRoot ? loadCursorIgnoreRules(workspaceRoot) : undefined;
  const excluded = new Set<string>();
  const items: ScanConflict[] = [];
  let excludedFindingCount = 0;

  for (const raw of conflicts) {
    const file = raw.provenance?.file;
    if (!pathAllowed(file, rules)) {
      excludedFindingCount++;
      if (file) {
        excluded.add(file);
      }
      continue;
    }
    items.push(maskConflict(raw));
  }

  return { items, excludedPathCount: excluded.size, excludedFindingCount };
}