import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { buildSummaryData } from '../summary/build-summary-data.js';
import { formatSummaryMarkdown } from '../summary/format-md.js';
import { formatSummaryText } from '../summary/format-text.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  computeModelRevision,
  scanProject,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface SummaryRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface SummaryRunResult {
  exitCode: number;
  truncated: boolean;
}

export async function runSummaryCommand(
  options: SummaryRunOptions,
  io: CliIo,
): Promise<SummaryRunResult> {
  if (options.commandArgs.length > 0) {
    return { exitCode: 2, truncated: false };
  }

  const started = performance.now();
  let scan: ProjectScanResult;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitSummaryFailure(options, io, message);
    return { exitCode: 3, truncated: false };
  }
  const scanDurationMs = performance.now() - started;

  const modelRevision = computeModelRevision(scan);
  const data = buildSummaryData(scan, scanDurationMs);

  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'summary',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText =
    options.format === 'md'
      ? formatSummaryMarkdown(data, scan.workspaceRoot)
      : formatSummaryText(data, scan.workspaceRoot);

  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated };
}

function emitSummaryFailure(
  options: SummaryRunOptions,
  io: CliIo,
  message: string,
): void {
  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'summary',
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