import {
  SCHEMA_VERSION,
  buildSchemaChronology,
  computeModelRevision,
  scanProject,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { formatTimelineText } from '../timeline/format-timeline-text.js';
import { parseTimelineArgs } from '../timeline/parse-timeline-args.js';
import { truncateOutput } from '../truncate.js';

export interface TimelineRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface TimelineRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runTimelineCommand(
  options: TimelineRunOptions,
  io: CliIo,
): Promise<TimelineRunResult> {
  const parsed = parseTimelineArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'timeline accepts no positional arguments',
    };
  }

  const asJson = options.format === 'json';

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('timeline', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);

  let chronology;
  try {
    chronology = await buildSchemaChronology(options.workspaceRoot, scan);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (asJson) {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'timeline',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code: 'timeline_failed', message },
        data: null,
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return { exitCode: 3, truncated: false };
    }
    io.stderr(`Error: schema chronology failed: ${message}\n`);
    return { exitCode: 3, truncated: false };
  }

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'timeline',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: chronology.partial,
      ok: true,
      error: null,
      data: chronology,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: chronology.partial };
  }

  const rawText = formatTimelineText(chronology, parsed.table, parsed.limit);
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