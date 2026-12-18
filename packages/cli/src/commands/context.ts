import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { formatContextAmbiguousMarkdown } from '../context/format-md.js';
import { parseContextArgs } from '../context/parse-context-args.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  buildEntityCardModel,
  computeModelRevision,
  formatEntityContextMarkdown,
  prepareEntityCardModelForExport,
  resolveEntityContextTarget,
  scanProject,
  type EntityContextTargetMatch,
} from '@jmix-navigator/core';

export interface ContextRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface ContextRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

/** Entity `context` defaults to Markdown when neither --json nor --md is set. */
function effectiveFormat(format: OutputFormat): 'json' | 'md' {
  if (format === 'json') {
    return 'json';
  }
  return 'md';
}

export async function runContextCommand(
  options: ContextRunOptions,
  io: CliIo,
): Promise<ContextRunResult> {
  const parsed = parseContextArgs(options.commandArgs);

  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'context entity accepts only one target argument',
    };
  }

  const subject = parsed.subject!;
  const target = parsed.target!;
  const outFormat = effectiveFormat(options.format);

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitContextScanFailure(options, io, message, outFormat);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  const resolved = resolveEntityContextTarget(scan, target);

  if (resolved.status === 'ambiguous') {
    return emitAmbiguous(
      options,
      io,
      modelRevision,
      scan.workspaceRoot,
      subject,
      target,
      resolved.matches,
      outFormat,
    );
  }

  if (resolved.status === 'not_found') {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, subject, target, outFormat);
  }

  const model = buildEntityCardModel(scan, resolved.entityId);
  if (!model) {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, subject, target, outFormat);
  }

  if (outFormat === 'json') {
    const exportModel = prepareEntityCardModelForExport(
      model,
      options.workspaceRoot,
    ).model;
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'context',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data: exportModel,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText = formatEntityContextMarkdown(scan, resolved.entityId, {
    workspaceRoot: options.workspaceRoot,
  });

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

function emitAmbiguous(
  options: ContextRunOptions,
  io: CliIo,
  modelRevision: string,
  workspaceRoot: string,
  subject: string,
  target: string,
  matches: EntityContextTargetMatch[],
  outFormat: 'json' | 'md',
): ContextRunResult {
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'context',
      modelRevision,
      workspaceRoot,
      truncated: false,
      ok: false,
      error: {
        code: 'ambiguous_target',
        message: `Target "${target}" matched ${matches.length} entities`,
      },
      data: {
        subject: 'entity',
        target,
        ambiguous: matches,
      },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 2, truncated: false };
  }

  const rawText = formatContextAmbiguousMarkdown(subject, target, matches);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 2, truncated };
}

function emitNotFound(
  _options: ContextRunOptions,
  io: CliIo,
  modelRevision: string | null,
  workspaceRoot: string,
  _subject: string,
  target: string,
  outFormat: 'json' | 'md',
): ContextRunResult {
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'context',
      modelRevision,
      workspaceRoot,
      truncated: false,
      ok: false,
      error: { code: 'not_found', message: `No entity matched target "${target}"` },
      data: { subject: 'entity', target },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 1, truncated: false };
  }

  io.stderr(`Error: no entity matched target "${target}"\n`);
  return { exitCode: 1, truncated: false };
}

function emitContextScanFailure(
  options: ContextRunOptions,
  io: CliIo,
  message: string,
  outFormat: 'json' | 'md',
): void {
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'context',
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