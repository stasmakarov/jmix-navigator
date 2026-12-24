import {
  SCHEMA_VERSION,
  buildTableLensMetrics,
  computeModelRevision,
  scanProject,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { formatTablelensText } from '../tablelens/format-tablelens-text.js';
import { parseTablelensArgs } from '../tablelens/parse-tablelens-args.js';
import { truncateOutput } from '../truncate.js';

export interface TablelensRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface TablelensRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runTablelensCommand(
  options: TablelensRunOptions,
  io: CliIo,
): Promise<TablelensRunResult> {
  const parsed = parseTablelensArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'tablelens accepts no positional arguments',
    };
  }

  const asJson = options.format === 'json';

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('tablelens', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const metrics = buildTableLensMetrics(options.workspaceRoot, scan);

  const data = {
    kind: parsed.kind,
    sort: parsed.sortField,
    limit: parsed.limit,
    metrics,
  };

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'tablelens',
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

  const rawText = formatTablelensText(metrics, parsed.kind, parsed.sortField, parsed.limit);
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