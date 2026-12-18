import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { formatFindMarkdown } from '../find/format-md.js';
import { isQueryMissing, parseFindArgs } from '../find/parse-find-args.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  computeModelRevision,
  findNodes,
  scanProject,
} from '@jmix-navigator/core';

export interface FindRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface FindRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runFindCommand(
  options: FindRunOptions,
  io: CliIo,
): Promise<FindRunResult> {
  const parsed = parseFindArgs(options.commandArgs);

  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'find accepts only one query argument',
    };
  }
  if (isQueryMissing(parsed.query)) {
    return { exitCode: 2, truncated: false, usageMessage: 'find requires a non-empty query' };
  }

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitFindFailure(options, io, message);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const data = findNodes(scan, {
    query: parsed.query!,
    kind: parsed.kind,
    moduleName: parsed.moduleName,
    limit: parsed.limit,
    exact: parsed.exact,
  });

  const outputTruncated = data.truncated;

  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'find',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: outputTruncated,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: outputTruncated };
  }

  const rawText = formatFindMarkdown(data);

  const { text, truncated: maxCharsTruncated } = truncateOutput(rawText, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated: maxCharsTruncated || outputTruncated };
}

function emitFindFailure(options: FindRunOptions, io: CliIo, message: string): void {
  if (options.format === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'find',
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