import path from 'node:path';

import {
  ARCH_CONFIG_FILE_NAME,
  applyExportHygiene,
  generateArchConfigDraft,
  SCHEMA_VERSION,
} from '@jmix-navigator/core';

import { buildArchCheckData } from '../arch/build-arch-check-data.js';
import { buildRestructuringPlan } from '../arch/build-restructuring-plan.js';
import { formatProjectMapMdc } from '../arch/format-project-map-mdc.js';
import {
  formatArchCheckMarkdown,
  formatArchCheckText,
  formatRestructuringPlanMarkdown,
} from '../arch/format-arch-md.js';
import { loadArchitectureWorkspaceContext } from '../arch/load-arch-context.js';
import { parseArchArgs } from '../arch/parse-arch-args.js';
import {
  SafeWriteRefusedError,
  lstatExists,
  safeWriteFile,
} from '../arch/safe-workspace-write.js';
import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import type { OutputFormat } from '../parse-argv.js';
import { truncateOutput } from '../truncate.js';

const PROJECT_MAP_RULE_REL = '.cursor/rules/jmix-navigator-project-map.mdc';

export interface ArchRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface ArchRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

function effectiveMdDefault(format: OutputFormat, subcommand: string): 'json' | 'md' | 'text' {
  if (format === 'json') {
    return 'json';
  }
  if (format === 'md') {
    return 'md';
  }
  if (subcommand === 'restructuring-plan' || subcommand === 'export-rules') {
    return 'md';
  }
  return 'text';
}

export async function runArchCommand(
  options: ArchRunOptions,
  io: CliIo,
): Promise<ArchRunResult> {
  const parsed = parseArchArgs(options.commandArgs);
  if ('usageError' in parsed && parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (!parsed.subcommand) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'arch requires a subcommand',
    };
  }

  switch (parsed.subcommand) {
    case 'check':
      return runArchCheck(options, parsed.failOnError, io);
    case 'init':
      return runArchInit(options, parsed.write, parsed.force, io);
    case 'export-rules':
      return runArchExportRules(options, parsed.write, parsed.force, io);
    case 'restructuring-plan':
      return runArchRestructuringPlan(options, io);
    default:
      return { exitCode: 2, truncated: false, usageMessage: 'unknown arch subcommand' };
  }
}

async function runArchCheck(
  options: ArchRunOptions,
  failOnError: boolean,
  io: CliIo,
): Promise<ArchRunResult> {
  const outFormat = effectiveMdDefault(options.format, 'check');
  let ctx;
  try {
    ctx = await loadArchitectureWorkspaceContext(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure(options, io, 'arch check', message, outFormat);
    return { exitCode: 3, truncated: false };
  }

  const data = buildArchCheckData(ctx.architecture, ctx.roleMenuFindings);
  const hasError = ctx.architecture.findings.some((f) => f.severity === 'error');
  const exitCode = failOnError && hasError ? 1 : 0;

  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'arch check',
      modelRevision: ctx.modelRevision,
      workspaceRoot: ctx.scan.workspaceRoot,
      truncated: false,
      ok: exitCode === 0,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode, truncated: false };
  }

  const rawText =
    outFormat === 'md'
      ? formatArchCheckMarkdown(ctx.architecture, ctx.roleMenuFindings, true)
      : formatArchCheckText(ctx.architecture, ctx.roleMenuFindings);

  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode, truncated };
}

async function runArchInit(
  options: ArchRunOptions,
  write: boolean,
  force: boolean,
  io: CliIo,
): Promise<ArchRunResult> {
  const json = options.format === 'json';
  let ctx;
  try {
    ctx = await loadArchitectureWorkspaceContext(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure(options, io, 'arch init', message, json ? 'json' : 'text');
    return { exitCode: 3, truncated: false };
  }

  const draft = generateArchConfigDraft({
    workspaceRoot: options.workspaceRoot,
    moduleMap: ctx.moduleMap,
    model: ctx.scan,
  });

  let written = false;
  let skipped = false;
  let skipReason: string | undefined;
  let writeError: { code: string; message: string } | undefined;

  if (write) {
    const absTarget = path.join(options.workspaceRoot, ARCH_CONFIG_FILE_NAME);
    if (lstatExists(absTarget) && !force) {
      skipped = true;
      skipReason = `${ARCH_CONFIG_FILE_NAME} already exists (use --force to overwrite)`;
    } else {
      try {
        safeWriteFile(options.workspaceRoot, ARCH_CONFIG_FILE_NAME, draft.yaml);
        written = true;
      } catch (err) {
        const message =
          err instanceof SafeWriteRefusedError
            ? err.message
            : err instanceof Error
              ? err.message
              : String(err);
        writeError = { code: 'write_refused', message };
        skipped = true;
        skipReason = message;
      }
    }
  }

  if (json) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'arch init',
      modelRevision: ctx.modelRevision,
      workspaceRoot: ctx.scan.workspaceRoot,
      truncated: false,
      ok: !skipped,
      error: skipped
        ? {
            code: writeError?.code ?? 'file_exists',
            message: skipReason ?? 'not written',
          }
        : null,
      data: {
        yaml: draft.yaml,
        notes: draft.notes,
        inferred: draft.inferred,
        dryRun: !write,
        written,
        path: ARCH_CONFIG_FILE_NAME,
        skipped,
      },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: skipped ? 2 : 0, truncated: false };
  }

  if (skipped) {
    io.stderr(`Error: ${skipReason}\n`);
    return { exitCode: 2, truncated: false };
  }

  io.stdout(draft.yaml.endsWith('\n') ? draft.yaml : `${draft.yaml}\n`);
  return { exitCode: 0, truncated: false };
}

async function runArchExportRules(
  options: ArchRunOptions,
  write: boolean,
  force: boolean,
  io: CliIo,
): Promise<ArchRunResult> {
  const outFormat = effectiveMdDefault(options.format, 'export-rules');
  let ctx;
  try {
    ctx = await loadArchitectureWorkspaceContext(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure(options, io, 'arch export-rules', message, outFormat);
    return { exitCode: 3, truncated: false };
  }

  const mdc = formatProjectMapMdc({
    scan: ctx.scan,
    moduleMap: ctx.moduleMap,
    archConfig: ctx.archConfig.config,
    architecture: ctx.architecture,
  });

  const relPath = PROJECT_MAP_RULE_REL;
  let written = false;
  let skipped = false;
  let skipReason: string | undefined;
  let writeError: { code: string; message: string } | undefined;

  if (write) {
    const absPath = path.join(options.workspaceRoot, relPath);
    if (lstatExists(absPath) && !force) {
      skipped = true;
      skipReason = `${relPath} already exists (use --force to overwrite)`;
    } else {
      try {
        safeWriteFile(options.workspaceRoot, relPath, mdc);
        written = true;
      } catch (err) {
        const message =
          err instanceof SafeWriteRefusedError
            ? err.message
            : err instanceof Error
              ? err.message
              : String(err);
        writeError = { code: 'write_refused', message };
        skipped = true;
        skipReason = message;
      }
    }
  }

  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'arch export-rules',
      modelRevision: ctx.modelRevision,
      workspaceRoot: ctx.scan.workspaceRoot,
      truncated: false,
      ok: !skipped,
      error: skipped
        ? {
            code: writeError?.code ?? 'file_exists',
            message: skipReason ?? 'not written',
          }
        : null,
      data: {
        path: relPath,
        content: mdc,
        dryRun: !write,
        written,
        skipped,
      },
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: skipped ? 2 : 0, truncated: false };
  }

  if (skipped) {
    io.stderr(`Error: ${skipReason}\n`);
    return { exitCode: 2, truncated: false };
  }

  const rawText = applyExportHygiene(mdc);
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 0, truncated };
}

async function runArchRestructuringPlan(
  options: ArchRunOptions,
  io: CliIo,
): Promise<ArchRunResult> {
  const outFormat = effectiveMdDefault(options.format, 'restructuring-plan');
  let ctx;
  try {
    ctx = await loadArchitectureWorkspaceContext(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure(options, io, 'arch restructuring-plan', message, outFormat);
    return { exitCode: 3, truncated: false };
  }

  const data = buildRestructuringPlan({
    scan: ctx.scan,
    moduleMap: ctx.moduleMap,
    archConfig: ctx.archConfig,
    architecture: ctx.architecture,
  });

  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'arch restructuring-plan',
      modelRevision: ctx.modelRevision,
      workspaceRoot: ctx.scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  const rawText = applyExportHygiene(formatRestructuringPlanMarkdown(data));
  const { text, truncated } = truncateOutput(rawText, options.maxChars);
  io.stdout(text.endsWith('\n') ? text : `${text}\n`);
  return { exitCode: 0, truncated };
}

function emitScanFailure(
  options: ArchRunOptions,
  io: CliIo,
  command: string,
  message: string,
  outFormat: 'json' | 'md' | 'text',
): void {
  if (outFormat === 'json') {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command,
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