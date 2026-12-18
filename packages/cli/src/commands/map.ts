import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { parseMapArgs } from '../map/parse-map-args.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  applyExportHygiene,
  buildMapData,
  computeModelRevision,
  formatMapMarkdown,
  scanProject,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface MapRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface MapRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

/** `map` defaults to Markdown when neither --json nor --md is set. */
function effectiveMapFormat(format: OutputFormat): 'json' | 'md' {
  if (format === 'json') {
    return 'json';
  }
  return 'md';
}

export async function runMapCommand(
  options: MapRunOptions,
  io: CliIo,
): Promise<MapRunResult> {
  const parsed = parseMapArgs(options.commandArgs);

  if (parsed.notImplementedMessage) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: parsed.notImplementedMessage,
    };
  }

  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }

  const outFormat = effectiveMapFormat(options.format);

  let scan: ProjectScanResult;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitMapScanFailure(options, io, message, outFormat);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const data = buildMapData(scan, options.workspaceRoot);

  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'map',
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

  const rawText = applyExportHygiene(formatMapMarkdown(data));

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

function emitMapScanFailure(
  options: MapRunOptions,
  io: CliIo,
  message: string,
  outFormat: 'json' | 'md',
): void {
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'map',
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