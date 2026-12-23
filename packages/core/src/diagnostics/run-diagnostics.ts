import fs from 'node:fs';
import path from 'node:path';

import { runArchitectureDiagnostics } from '../arch/bp-rules.js';
import { ARCH_CONFIG_FILE_NAME } from '../arch/parse-arch-config.js';
import type { ArchitectureDiagnosticsResult, ParsedArchConfig } from '../arch/types.js';
import type { ModuleMapResult } from '../modules/types.js';
import type { DiagnosticFinding, ProjectScanResult } from '../model/index.js';
import { buildLiquibaseColumnModel } from '../resolver/liquibase-table-columns.js';
import type { ParsedViewDescriptor } from '../scanner/xml/parse-view-descriptor.js';
import { runColumnNotInLiquibaseDiagnostics } from './column-not-in-liquibase.js';
import { runMissingMessageKeyDiagnostics } from './missing-message-key.js';

export interface DiagnosticsInput {
  scan: ProjectScanResult;
  viewParseByPath: Map<string, ParsedViewDescriptor | 'parse-error' | 'fragment'>;
  /** When true, populate {@link architectureOutput} when architecture analysis is opted in. */
  includeArchitecture?: boolean;
  workspaceRoot?: string;
  moduleMap?: ModuleMapResult;
  archConfigResult?: ParsedArchConfig;
  architectureOptions?: {
    enabledRules?: string[];
    respectCursorIgnore?: boolean;
  };
  /** Populated when architecture diagnostics run successfully. */
  architectureOutput?: ArchitectureDiagnosticsResult;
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

  const architectureOptedIn =
    input.includeArchitecture &&
    input.workspaceRoot &&
    input.moduleMap &&
    (input.architectureOptions?.enabledRules?.length
      ? true
      : fs.existsSync(path.join(path.resolve(input.workspaceRoot), ARCH_CONFIG_FILE_NAME)));

  if (architectureOptedIn) {
    const architecture = runArchitectureDiagnostics(
      input.workspaceRoot!,
      scan,
      input.moduleMap!,
      input.archConfigResult,
      {
        enabledRules: input.architectureOptions?.enabledRules,
        respectCursorIgnore: input.architectureOptions?.respectCursorIgnore,
      },
    );
    if (input.architectureOutput) {
      input.architectureOutput.findings = architecture.findings;
      input.architectureOutput.suppressed = architecture.suppressed;
    } else {
      input.architectureOutput = architecture;
    }
  }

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