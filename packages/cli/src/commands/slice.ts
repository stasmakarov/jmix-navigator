import {
  SCHEMA_VERSION,
  buildEntitySliceByModule,
  buildGroupedEntityGraph,
  computeModelRevision,
  renderEntityErMermaid,
  renderEntitySliceMermaid,
  scanProject,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { parseSliceArgs } from '../slice/parse-slice-args.js';
import { formatGroupedEntityGraphText } from '../slice/format-grouped-text.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { truncateOutput } from '../truncate.js';

export interface SliceRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface SliceRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

export async function runSliceCommand(
  options: SliceRunOptions,
  io: CliIo,
): Promise<SliceRunResult> {
  const parsed = parseSliceArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'slice accepts only one entity target',
    };
  }

  const asJson = options.format === 'json';

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('slice', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);

  if (parsed.mode === 'grouped-entities') {
    const graph = buildGroupedEntityGraph(scan);
    const groupedText = formatGroupedEntityGraphText(graph);
    return emitSliceOutput(options, io, modelRevision, scan.workspaceRoot, asJson, groupedText, {
      kind: 'grouped',
      graph,
    });
  }

  if (parsed.mode === 'er') {
    const entityName = parsed.entityName!;
    const resolved = buildEntitySliceByModule(scan, entityName);
    if (resolved.status === 'not_found') {
      return emitSliceTargetError(options, io, asJson, 'not_found', entityName);
    }
    if (resolved.status === 'ambiguous') {
      return emitSliceTargetError(options, io, asJson, 'ambiguous', entityName, resolved.entityIds);
    }
    const erMermaid = renderEntityErMermaid(scan, { entityIds: [resolved.slice.entityId] });
    return emitSliceOutput(options, io, modelRevision, scan.workspaceRoot, asJson, erMermaid, {
      kind: 'er',
      entityId: resolved.slice.entityId,
      mermaid: erMermaid,
    });
  }

  const result = buildEntitySliceByModule(scan, parsed.entityName!, {
    workspaceRoot: options.workspaceRoot,
  });
  if (result.status === 'not_found') {
    return emitSliceTargetError(options, io, asJson, 'not_found', parsed.entityName!);
  }
  if (result.status === 'ambiguous') {
    return emitSliceTargetError(options, io, asJson, 'ambiguous', parsed.entityName!, result.entityIds);
  }

  const mermaid = renderEntitySliceMermaid(result.slice);
  return emitSliceOutput(options, io, modelRevision, scan.workspaceRoot, asJson, mermaid, {
    kind: 'slice',
    slice: result.slice,
    mermaid,
  });
}

type SliceData =
  | { kind: 'slice'; slice: unknown; mermaid: string }
  | { kind: 'grouped'; graph: unknown }
  | { kind: 'er'; entityId: string; mermaid: string };

function emitSliceOutput(
  options: SliceRunOptions,
  io: CliIo,
  modelRevision: string,
  workspaceRoot: string,
  asJson: boolean,
  defaultText: string,
  data: SliceData,
): SliceRunResult {
  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'slice',
      modelRevision,
      workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText =
    data.kind === 'slice' || data.kind === 'er' ? data.mermaid : defaultText;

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

function emitSliceTargetError(
  options: SliceRunOptions,
  io: CliIo,
  asJson: boolean,
  code: 'not_found' | 'ambiguous',
  target: string,
  matches?: string[],
): SliceRunResult {
  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'slice',
      modelRevision: null,
      workspaceRoot: options.workspaceRoot,
      truncated: false,
      ok: false,
      error: {
        code,
        message:
          code === 'not_found'
            ? `entity not found: ${target}`
            : `ambiguous entity: ${target}`,
      },
      data: matches ? { matches } : null,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: code === 'not_found' ? 1 : 2, truncated: false };
  }

  if (code === 'ambiguous' && matches) {
    io.stderr(`Error: ambiguous entity "${target}". Candidates:\n`);
    for (const id of matches) {
      io.stderr(`  ${id}\n`);
    }
    return { exitCode: 2, truncated: false, usageMessage: 'ambiguous entity target' };
  }

  io.stderr(`Error: entity not found: ${target}\n`);
  return { exitCode: 1, truncated: false };
}