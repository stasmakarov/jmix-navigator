import {
  SCHEMA_VERSION,
  computeModelRevision,
  scanProject,
  searchBusinessTerms,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { formatTermsText } from '../terms/format-terms-text.js';
import { parseTermsArgs } from '../terms/parse-terms-args.js';
import { truncateOutput } from '../truncate.js';

export interface TermsRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface TermsRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runTermsCommand(
  options: TermsRunOptions,
  io: CliIo,
): Promise<TermsRunResult> {
  const parsed = parseTermsArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'terms accepts only one query argument',
    };
  }

  const asJson = options.format === 'json';

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('terms', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const data = searchBusinessTerms(scan, parsed.query!, { limit: parsed.limit });

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'terms',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: data.truncated,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: data.truncated };
  }

  const rawText = formatTermsText(data);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated: truncated || data.truncated };
}