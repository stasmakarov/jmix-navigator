import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { buildEnvelope } from '../envelope.js';
import { formatContextAmbiguousMarkdown } from '../context/format-md.js';
import { parseContextArgs, type ContextSubject } from '../context/parse-context-args.js';
import { truncateOutput } from '../truncate.js';

import {
  SCHEMA_VERSION,
  buildEntityCardModel,
  buildViewContextModel,
  computeModelRevision,
  formatEntityContextMarkdown,
  formatViewContextMarkdown,
  prepareEntityCardModelForExport,
  prepareViewContextForExport,
  resolveEntityContextTarget,
  resolveViewContextTarget,
  scanProject,
  type EntityContextTargetMatch,
  type ViewContextTargetMatch,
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

/** `context` defaults to Markdown when neither --json nor --md is set. */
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
      usageMessage: 'context accepts only one target argument',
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

  if (subject === 'entity') {
    return runEntityContext(options, io, scan, modelRevision, target, outFormat);
  }

  return runViewContext(options, io, scan, modelRevision, target, outFormat);
}

async function runEntityContext(
  options: ContextRunOptions,
  io: CliIo,
  scan: Awaited<ReturnType<typeof scanProject>>,
  modelRevision: string,
  target: string,
  outFormat: 'json' | 'md',
): Promise<ContextRunResult> {
  const resolved = resolveEntityContextTarget(scan, target);

  if (resolved.status === 'ambiguous') {
    return emitAmbiguous(
      options,
      io,
      modelRevision,
      scan.workspaceRoot,
      'entity',
      target,
      resolved.matches,
      resolved.matches.map((m) => ({
        nodeId: m.nodeId,
        provenance: m.provenance,
        detail: m.fqn,
      })),
      outFormat,
    );
  }

  if (resolved.status === 'not_found') {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, 'entity', target, outFormat);
  }

  const model = buildEntityCardModel(scan, resolved.entityId);
  if (!model) {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, 'entity', target, outFormat);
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

  return emitMarkdownSuccess(options, io, rawText);
}

async function runViewContext(
  options: ContextRunOptions,
  io: CliIo,
  scan: Awaited<ReturnType<typeof scanProject>>,
  modelRevision: string,
  target: string,
  outFormat: 'json' | 'md',
): Promise<ContextRunResult> {
  const resolved = resolveViewContextTarget(scan, target);

  if (resolved.status === 'ambiguous') {
    return emitAmbiguous(
      options,
      io,
      modelRevision,
      scan.workspaceRoot,
      'view',
      target,
      resolved.matches,
      resolved.matches.map((m) => ({
        nodeId: m.nodeId,
        provenance: m.provenance,
        detail: m.viewId,
      })),
      outFormat,
    );
  }

  if (resolved.status === 'not_found') {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, 'view', target, outFormat);
  }

  const model = buildViewContextModel(scan, resolved.viewNodeId);
  if (!model) {
    return emitNotFound(options, io, modelRevision, scan.workspaceRoot, 'view', target, outFormat);
  }

  if (outFormat === 'json') {
    const exportModel = prepareViewContextForExport(model, options.workspaceRoot).model;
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

  const rawText = formatViewContextMarkdown(scan, resolved.viewNodeId, {
    workspaceRoot: options.workspaceRoot,
  });

  return emitMarkdownSuccess(options, io, rawText);
}

function emitMarkdownSuccess(
  options: ContextRunOptions,
  io: CliIo,
  rawText: string,
): ContextRunResult {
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
  subject: ContextSubject,
  target: string,
  ambiguousJson: EntityContextTargetMatch[] | ViewContextTargetMatch[],
  markdownMatches: { nodeId: string; provenance: { file: string; line: number }; detail?: string }[],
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
        message: `Target "${target}" matched ${ambiguousJson.length} ${subject === 'entity' ? 'entities' : 'views'}`,
      },
      data: {
        subject,
        target,
        ambiguous: ambiguousJson,
      },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 2, truncated: false };
  }

  const rawText = formatContextAmbiguousMarkdown(subject, target, markdownMatches);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 2, truncated };
}

function emitNotFound(
  _options: ContextRunOptions,
  io: CliIo,
  modelRevision: string | null,
  workspaceRoot: string,
  subject: ContextSubject,
  target: string,
  outFormat: 'json' | 'md',
): ContextRunResult {
  const label = subject === 'entity' ? 'entity' : 'view';
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'context',
      modelRevision,
      workspaceRoot,
      truncated: false,
      ok: false,
      error: { code: 'not_found', message: `No ${label} matched target "${target}"` },
      data: { subject, target },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 1, truncated: false };
  }

  io.stderr(`Error: no ${label} matched target "${target}"\n`);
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