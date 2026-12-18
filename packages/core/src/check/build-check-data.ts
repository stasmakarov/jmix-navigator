import {
  DIAGNOSTIC_RULE_IDS,
  filterDiagnosticsByRules,
  type ParsedDiagnosticRuleFilter,
} from '../diagnostics/diagnostic-rules.js';
import type {
  DiagnosticFinding,
  DiagnosticRuleId,
  ScanConflict,
  ScanGap,
  UnresolvedReference,
} from '../model/issues.js';
import type { ProjectScanResult } from '../model/index.js';

import {
  filterConflictsForExport,
  filterDiagnosticFindingsForExport,
  filterScanGapsForExport,
  filterUnresolvedForExport,
} from './prepare-check-export.js';

export interface CheckData {
  rulesRequested: DiagnosticRuleId[] | null;
  diagnostics: {
    violations: DiagnosticFinding[];
    unknown: DiagnosticFinding[];
  };
  scanIssues: {
    gaps: ScanGap[];
    unresolved: UnresolvedReference[];
    conflicts: ScanConflict[];
  };
}

export interface BuildCheckDataOptions {
  workspaceRoot: string;
  ruleFilter: ParsedDiagnosticRuleFilter;
}

export function buildCheckData(
  scan: ProjectScanResult,
  options: BuildCheckDataOptions,
): CheckData {
  const rulesRequested = ruleFilterToRequested(options.ruleFilter);

  const filtered = filterDiagnosticsByRules(scan.diagnostics, options.ruleFilter.requested);

  const violationsRaw = filtered.filter((d) => d.status === 'violation');
  const unknownRaw = filtered.filter((d) => d.status === 'unknown');

  const violations = filterDiagnosticFindingsForExport(violationsRaw, options.workspaceRoot).items;
  const unknown = filterDiagnosticFindingsForExport(unknownRaw, options.workspaceRoot).items;

  const gaps = filterScanGapsForExport(scan.gaps, options.workspaceRoot).items;
  const unresolved = filterUnresolvedForExport(scan.unresolved, options.workspaceRoot).items;
  const conflicts = filterConflictsForExport(scan.conflicts, options.workspaceRoot).items;

  return {
    rulesRequested,
    diagnostics: { violations, unknown },
    scanIssues: { gaps, unresolved, conflicts },
  };
}

function ruleFilterToRequested(filter: ParsedDiagnosticRuleFilter): DiagnosticRuleId[] | null {
  const all = [...DIAGNOSTIC_RULE_IDS].sort();
  const requested = [...filter.requested].sort();
  if (requested.length === all.length && requested.every((id, i) => id === all[i]!)) {
    return null;
  }
  return requested;
}

export function checkHasViolations(data: CheckData): boolean {
  return data.diagnostics.violations.length > 0;
}