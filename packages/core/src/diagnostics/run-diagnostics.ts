import type { DiagnosticFinding, ProjectScanResult } from '../model/index.js';
import { buildLiquibaseColumnModel } from '../resolver/liquibase-table-columns.js';
import type { ParsedViewDescriptor } from '../scanner/xml/parse-view-descriptor.js';
import { runColumnNotInLiquibaseDiagnostics } from './column-not-in-liquibase.js';
import { runMissingMessageKeyDiagnostics } from './missing-message-key.js';

export interface DiagnosticsInput {
  scan: ProjectScanResult;
  viewParseByPath: Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>;
}

export function runDiagnostics(input: DiagnosticsInput): DiagnosticFinding[] {
  const { scan, viewParseByPath } = input;
  const liquibaseModel = buildLiquibaseColumnModel(
    scan.modules,
    scan.liquibaseChangelogs,
    scan.liquibaseOperations,
  );

  const missingKeys = runMissingMessageKeyDiagnostics({
    modules: scan.modules,
    messageEntries: scan.messageEntries,
    projectProperties: scan.projectProperties,
    viewParseByPath,
    menuItems: scan.menuItems,
  });

  const columns = runColumnNotInLiquibaseDiagnostics({
    modules: scan.modules,
    entities: scan.entities,
    attributes: scan.attributes,
    relations: scan.relations,
    liquibaseModel,
  });

  const merged = [...missingKeys, ...columns];
  merged.sort(compareFindings);
  return merged;
}

function compareFindings(a: DiagnosticFinding, b: DiagnosticFinding): number {
  return (
    a.ruleId.localeCompare(b.ruleId) ||
    (a.provenance.file ?? '').localeCompare(b.provenance.file ?? '') ||
    (a.provenance.line ?? 0) - (b.provenance.line ?? 0) ||
    a.subject.localeCompare(b.subject) ||
    a.id.localeCompare(b.id)
  );
}