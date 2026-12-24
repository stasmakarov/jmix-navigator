import {
  SCHEMA_VERSION,
  buildFocusGraph,
  computeModelRevision,
  scanProject,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import { formatFocusGraphText } from '../focus/format-focus-text.js';
import { parseFocusArgs } from '../focus/parse-focus-args.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { truncateOutput } from '../truncate.js';

export interface FocusRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface FocusRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runFocusCommand(
  options: FocusRunOptions,
  io: CliIo,
): Promise<FocusRunResult> {
  const parsed = parseFocusArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'focus accepts only one center id',
    };
  }

  const asJson = options.format === 'json';

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('focus', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const result = buildFocusGraph(scan, parsed.centerId!, {
    depth: parsed.hops,
    maxNodes: parsed.maxNodes,
    workspaceRoot: options.workspaceRoot,
  });

  if (result.status === 'not_found') {
    if (asJson) {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'focus',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code: 'not_found', message: `node not found: ${parsed.centerId}` },
        data: null,
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return { exitCode: 1, truncated: false };
    }
    io.stderr(`Error: node not found: ${parsed.centerId}\n`);
    return { exitCode: 1, truncated: false };
  }

  if (result.status === 'ambiguous') {
    if (asJson) {
      const envelope = buildEnvelope({
        coreSchemaVersion: SCHEMA_VERSION,
        command: 'focus',
        modelRevision,
        workspaceRoot: scan.workspaceRoot,
        truncated: false,
        ok: false,
        error: { code: 'ambiguous', message: `ambiguous node: ${parsed.centerId}` },
        data: { matches: result.matches },
      });
      io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
      return { exitCode: 2, truncated: false };
    }
    io.stderr(`Error: ambiguous node "${parsed.centerId}". Candidates:\n`);
    for (const id of result.matches) {
      io.stderr(`  ${id}\n`);
    }
    return { exitCode: 2, truncated: false, usageMessage: 'ambiguous focus center' };
  }

  const graph = result.graph;

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'focus',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: graph.truncated,
      ok: true,
      error: null,
      data: { graph },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: graph.truncated };
  }

  const rawText =
    options.format === 'md' ? formatFocusGraphText(graph) : formatFocusGraphText(graph);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  let output = text;
  if (
    !output.endsWith('\n') &&
    (options.maxChars === undefined || output.length + 1 <= options.maxChars)
  ) {
    output += '\n';
  }
  io.stdout(output);
  return { exitCode: 0, truncated: truncated || graph.truncated };
}