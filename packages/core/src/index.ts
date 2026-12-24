/** Workspace package id. */
export const PACKAGE_NAME = '@jmix-navigator/core';

export * from './model/index.js';
export * from './discovery/index.js';
export { runDiagnostics } from './diagnostics/run-diagnostics.js';
export * from './queries/find-nodes.js';
export * from './queries/index.js';
export * from './resolver/message-index.js';
export * from './indexes/index.js';
export * from './linking/index.js';
export * from './graph/index.js';
export * from './context/index.js';
export * from './check/index.js';
export * from './map/index.js';
export {
  DIAGNOSTIC_RULE_IDS,
  isDiagnosticRuleId,
  parseDiagnosticRuleFilter,
  filterDiagnosticsByRules,
  type ParsedDiagnosticRuleFilter,
} from './diagnostics/diagnostic-rules.js';
export { formatScanSummary } from './cli/format-scan-summary.js';
export * from './config/index.js';
export * from './properties/index.js';
export * from './skills/index.js';
export * from './tasks/index.js';
export * from './modules/index.js';
export * from './arch/index.js';
export * from './roles/index.js';
export * from './services/index.js';
export * from './git/index.js';
export * from './timeline/index.js';
export * from './addons/index.js';
export * from './navigation/index.js';
export * from './visualizations/index.js';
