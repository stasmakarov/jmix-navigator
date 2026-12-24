import {
  SCHEMA_VERSION,
  buildSemanticDiff,
  computeModelRevision,
  renderSemanticDiffMarkdown,
  scanProject,
} from '@jmix-navigator/core';

import { parseChangesArgs } from '../changes/parse-changes-args.js';
import { semanticDiffForJson } from '../changes/serialize-semantic-diff.js';
import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { truncateOutput } from '../truncate.js';

export interface ChangesRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface ChangesRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

function effectiveChangesJson(
  globalFormat: OutputFormat,
  commandFormat?: 'markdown' | 'json',
): boolean {
  if (globalFormat === 'json' || commandFormat === 'json') {
    return true;
  }
  return false;
}

export async function runChangesCommand(
  options: ChangesRunOptions,
  io: CliIo,
): Promise<ChangesRunResult> {
  const parsed = parseChangesArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'changes accepts at most two git refs',
    };
  }

  const asJson = effectiveChangesJson(options.format, parsed.commandFormat);

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('changes', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);

  let diff;
  try {
    diff = await buildSemanticDiff(options.workspaceRoot, {
      baseRef: parsed.baseRef!,
      headRef: parsed.headRef,
      currentModel: parsed.headRef === undefined ? scan : undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = message.includes('not a git repository') ? 'not_a_git_repo' : 'diff_failed';
    if (asJson) {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'changes',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code, message },
        data: null,
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return {
        exitCode: code === 'diff_failed' && message.includes('leading') ? 2 : 3,
        truncated: false,
      };
    }
    if (message.includes('leading')) {
      io.stderr(`Error: ${message}\n`);
      return { exitCode: 2, truncated: false };
    }
    io.stderr(`Error: semantic diff failed: ${message}\n`);
    return { exitCode: 3, truncated: false };
  }

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'changes',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data: semanticDiffForJson(diff),
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText = renderSemanticDiffMarkdown(diff);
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