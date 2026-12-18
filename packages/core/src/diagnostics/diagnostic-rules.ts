import type { DiagnosticRuleId } from '../model/issues.js';

export const DIAGNOSTIC_RULE_IDS: readonly DiagnosticRuleId[] = [
  'missing-message-key',
  'column-not-in-liquibase',
] as const;

const RULE_ID_SET = new Set<string>(DIAGNOSTIC_RULE_IDS);

export function isDiagnosticRuleId(id: string): id is DiagnosticRuleId {
  return RULE_ID_SET.has(id);
}

export interface ParsedDiagnosticRuleFilter {
  requested: DiagnosticRuleId[];
  unknown: string[];
}

/**
 * Partition CLI `--rule` values into known rule ids and unknown strings.
 * An empty input means all built-in rules (no filter).
 */
export function parseDiagnosticRuleFilter(ruleValues: string[]): ParsedDiagnosticRuleFilter {
  if (ruleValues.length === 0) {
    return { requested: [...DIAGNOSTIC_RULE_IDS], unknown: [] };
  }

  const requested: DiagnosticRuleId[] = [];
  const unknown: string[] = [];

  for (const raw of ruleValues) {
    if (isDiagnosticRuleId(raw)) {
      if (!requested.includes(raw)) {
        requested.push(raw);
      }
    } else {
      unknown.push(raw);
    }
  }

  requested.sort();
  unknown.sort();
  return { requested, unknown };
}

export function filterDiagnosticsByRules<T extends { ruleId: DiagnosticRuleId }>(
  diagnostics: T[],
  rules: DiagnosticRuleId[],
): T[] {
  const allowed = new Set(rules);
  return diagnostics.filter((d) => allowed.has(d.ruleId));
}