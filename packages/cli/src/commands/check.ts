import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { parseCheckArgs } from '../check/parse-check-args.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  buildCheckData,
  checkHasViolations,
  computeModelRevision,
  formatCheckMarkdown,
  formatCheckText,
  parseDiagnosticRuleFilter,
  scanProject,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface CheckRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface CheckRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runCheckCommand(
  options: CheckRunOptions,
  io: CliIo,
): Promise<CheckRunResult> {
  const parsed = parseCheckArgs(options.commandArgs);

  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }

  if (parsed.changedSince !== undefined) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: '--changed-since is not implemented yet',
    };
  }

  const ruleFilter = parseDiagnosticRuleFilter(parsed.ruleValues);
  if (ruleFilter.unknown.length > 0) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: `unknown diagnostic rule(s): ${ruleFilter.unknown.join(', ')}`,
    };
  }

  let scan: ProjectScanResult;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitCheckScanFailure(options, io, message);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const data = buildCheckData(scan, {
    workspaceRoot: options.workspaceRoot,
    ruleFilter,
  });

  const exitCode = checkHasViolations(data) ? 1 : 0;

  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'check',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: exitCode === 0,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode, truncated: false };
  }

  const rawText =
    options.format === 'md'
      ? formatCheckMarkdown(data, parsed.includeScanIssues)
      : formatCheckText(data, parsed.includeScanIssues);

  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode, truncated };
}

function emitCheckScanFailure(
  options: CheckRunOptions,
  io: CliIo,
  message: string,
): void {
  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'check',
      modelRevision: null,
      workspaceRoot: options.workspaceRoot,
      truncated: false,
      ok: false,
      error: { code: 'scan_failed', message },
      data: null,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return;
  }

  io.stderr(`Error: scan failed: ${message}\n`);
}