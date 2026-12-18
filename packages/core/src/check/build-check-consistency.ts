import type { ParsedDiagnosticRuleFilter } from '../diagnostics/diagnostic-rules.js';
import { filterDiagnosticsByRules } from '../diagnostics/diagnostic-rules.js';
import type {
  DiagnosticFinding,
  DiagnosticRuleId,
  DiagnosticSeverity,
  DiagnosticStatus,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
} from '../model/issues.js';
import type { Provenance } from '../model/provenance.js';
import type { ProjectScanResult } from '../model/index.js';
import { moduleIdForRepoPath, moduleNameForId } from '../queries/module-for-path.js';
import { candidateNodeIdsForUnresolved } from '../queries/unresolved-candidates.js';

import {
  filterConflictsForExport,
  filterDiagnosticFindingsForExport,
  filterScanGapsForExport,
  filterUnresolvedForExport,
} from './prepare-check-export.js';

export interface SourceRangeRef {
  line: number;
  column?: number;
  endLine?: number;
}

export type CheckConsistencyFindingKind = 'diagnostic' | 'gap' | 'unresolved' | 'conflict';

export interface CheckConsistencyFinding {
  id: string;
  kind: CheckConsistencyFindingKind;
  ruleId?: DiagnosticRuleId;
  severity?: DiagnosticSeverity;
  status?: DiagnosticStatus;
  message: string;
  file: string;
  range: SourceRangeRef;
  relatedNodeIds: string[];
  provenance: Provenance;
  module?: string;
  scanIssueKind?: string;
}

export interface CheckConsistencySummary {
  violations: number;
  unknown: number;
  scanIssues: number;
  excluded: number;
}

export interface BuildCheckConsistencyOptions {
  workspaceRoot: string;
  ruleFilter: ParsedDiagnosticRuleFilter;
  module?: string;
  file?: string;
  includeScanIssues?: boolean;
}

export interface BuildCheckConsistencyResult {
  findings: CheckConsistencyFinding[];
  summary: CheckConsistencySummary;
}

function sortFindings(a: CheckConsistencyFinding, b: CheckConsistencyFinding): number {
  return (
    a.file.localeCompare(b.file) ||
    a.range.line - b.range.line ||
    a.id.localeCompare(b.id)
  );
}

function diagnosticRow(
  scan: ProjectScanResult,
  finding: DiagnosticFinding,
): CheckConsistencyFinding {
  const file = finding.provenance.file;
  const moduleId = moduleIdForRepoPath(file, scan.modules);
  const related: string[] = [];
  if (finding.entityId) {
    related.push(finding.entityId);
  }
  return {
    id: finding.id,
    kind: 'diagnostic',
    ruleId: finding.ruleId,
    severity: finding.severity,
    status: finding.status,
    message: finding.message,
    file,
    range: {
      line: finding.provenance.line,
      column: finding.provenance.column,
      endLine: finding.provenance.endLine,
    },
    relatedNodeIds: related,
    provenance: finding.provenance,
    module: moduleNameForId(moduleId, scan.modules),
  };
}

function gapRow(scan: ProjectScanResult, gap: ScanGap): CheckConsistencyFinding {
  const file = gap.path ?? gap.provenance?.file ?? '';
  const line = gap.provenance?.line ?? 1;
  const prov: Provenance = gap.provenance ?? {
    file,
    line,
    confidence: 'explicit',
  };
  const moduleId = file ? moduleIdForRepoPath(file, scan.modules) : 'module:root';
  return {
    id: `gap:${gap.kind}:${file}:${line}:${gap.message}`,
    kind: 'gap',
    scanIssueKind: gap.kind,
    message: gap.message,
    file,
    range: { line, column: prov.column, endLine: prov.endLine },
    relatedNodeIds: [],
    provenance: prov,
    module: moduleNameForId(moduleId, scan.modules),
  };
}

function unresolvedRow(
  scan: ProjectScanResult,
  ref: UnresolvedReference,
): CheckConsistencyFinding {
  const file = ref.fromPath ?? ref.provenance?.file ?? '';
  const line = ref.provenance?.line ?? 1;
  const prov: Provenance = ref.provenance ?? {
    file,
    line,
    confidence: 'explicit',
  };
  const moduleId = file ? moduleIdForRepoPath(file, scan.modules) : 'module:root';
  return {
    id: `unresolved:${ref.kind}:${file}:${line}:${ref.symbol ?? ''}`,
    kind: 'unresolved',
    scanIssueKind: ref.kind,
    message: ref.message,
    file,
    range: { line, column: prov.column, endLine: prov.endLine },
    relatedNodeIds: candidateNodeIdsForUnresolved(scan, ref),
    provenance: prov,
    module: moduleNameForId(moduleId, scan.modules),
  };
}

function conflictRow(scan: ProjectScanResult, conflict: ScanConflict): CheckConsistencyFinding {
  const file = conflict.provenance?.file ?? '';
  const line = conflict.provenance?.line ?? 1;
  const prov: Provenance = conflict.provenance ?? {
    file,
    line,
    confidence: 'explicit',
  };
  const moduleId = file ? moduleIdForRepoPath(file, scan.modules) : 'module:root';
  return {
    id: `conflict:${conflict.kind}:${conflict.symbol}:${file}:${line}`,
    kind: 'conflict',
    scanIssueKind: conflict.kind,
    message: conflict.message,
    file,
    range: { line, column: prov.column, endLine: prov.endLine },
    relatedNodeIds: [...conflict.nodeIds].sort(),
    provenance: prov,
    module: moduleNameForId(moduleId, scan.modules),
  };
}

function passesScope(
  row: CheckConsistencyFinding,
  options: BuildCheckConsistencyOptions,
): boolean {
  if (options.module && row.module !== options.module) {
    return false;
  }
  if (options.file) {
    const prefix = options.file.replace(/\\/g, '/');
    if (!row.file.replace(/\\/g, '/').startsWith(prefix)) {
      return false;
    }
  }
  return true;
}

export function buildCheckConsistency(
  scan: ProjectScanResult,
  options: BuildCheckConsistencyOptions,
): BuildCheckConsistencyResult {
  const filtered = filterDiagnosticsByRules(scan.diagnostics, options.ruleFilter.requested);

  const violationsRaw = filtered.filter((d) => d.status === 'violation');
  const unknownRaw = filtered.filter((d) => d.status === 'unknown');

  const violationsExport = filterDiagnosticFindingsForExport(
    violationsRaw,
    options.workspaceRoot,
  );
  const unknownExport = filterDiagnosticFindingsForExport(unknownRaw, options.workspaceRoot);

  let excluded =
    violationsExport.excludedFindingCount + unknownExport.excludedFindingCount;

  const findings: CheckConsistencyFinding[] = [
    ...violationsExport.items.map((d) => diagnosticRow(scan, d)),
    ...unknownExport.items.map((d) => diagnosticRow(scan, d)),
  ];

  if (options.includeScanIssues) {
    const gapsExport = filterScanGapsForExport(scan.gaps, options.workspaceRoot);
    const unresolvedExport = filterUnresolvedForExport(scan.unresolved, options.workspaceRoot);
    const conflictsExport = filterConflictsForExport(scan.conflicts, options.workspaceRoot);
    excluded +=
      gapsExport.excludedFindingCount +
      unresolvedExport.excludedFindingCount +
      conflictsExport.excludedFindingCount;

    findings.push(
      ...gapsExport.items.map((g) => gapRow(scan, g)),
      ...unresolvedExport.items.map((u) => unresolvedRow(scan, u)),
      ...conflictsExport.items.map((c) => conflictRow(scan, c)),
    );
  }

  const scoped = findings.filter((f) => passesScope(f, options));
  scoped.sort(sortFindings);

  const violations = scoped.filter((f) => f.status === 'violation').length;
  const unknown = scoped.filter((f) => f.status === 'unknown').length;
  const scanIssues = options.includeScanIssues
    ? scoped.filter((f) => f.kind !== 'diagnostic').length
    : 0;

  return {
    findings: scoped,
    summary: {
      violations,
      unknown,
      scanIssues,
      excluded,
    },
  };
}