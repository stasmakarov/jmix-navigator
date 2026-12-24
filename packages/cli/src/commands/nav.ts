import {
  SCHEMA_VERSION,
  buildUiNavigationMap,
  computeModelRevision,
  renderUiNavigationMermaid,
  scanProject,
} from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';
import { filterUiNavigationMap } from '../nav/filter-nav-map.js';
import { formatNavSummaryText } from '../nav/format-nav-text.js';
import { parseNavArgs } from '../nav/parse-nav-args.js';
import type { OutputFormat } from '../parse-argv.js';
import { emitScanFailure } from '../shared/emit-scan-failure.js';
import { truncateOutput } from '../truncate.js';

export interface NavRunOptions {
  workspaceRoot: string;
  format: OutputFormat;
  maxChars?: number;
  commandArgs: string[];
}

export interface NavRunResult {
  exitCode: number;
  truncated: boolean;
  usageMessage?: string;
}

function effectiveNavJson(globalFormat: OutputFormat, commandFormat?: 'json' | 'mermaid'): boolean {
  if (globalFormat === 'json' || commandFormat === 'json') {
    return true;
  }
  return false;
}

function effectiveNavMermaid(
  globalFormat: OutputFormat,
  commandFormat?: 'json' | 'mermaid',
): boolean {
  if (effectiveNavJson(globalFormat, commandFormat)) {
    return false;
  }
  if (commandFormat === 'mermaid') {
    return true;
  }
  if (globalFormat === 'md') {
    return false;
  }
  return true;
}

export async function runNavCommand(
  options: NavRunOptions,
  io: CliIo,
): Promise<NavRunResult> {
  const parsed = parseNavArgs(options.commandArgs);
  if (parsed.usageError) {
    return { exitCode: 2, truncated: false, usageMessage: parsed.usageError };
  }
  if (parsed.extraPositional) {
    return {
      exitCode: 2,
      truncated: false,
      usageMessage: 'nav accepts no positional arguments',
    };
  }

  const asJson = effectiveNavJson(options.format, parsed.commandFormat);
  const asMermaid = effectiveNavMermaid(options.format, parsed.commandFormat);

  let scan;
  try {
    scan = await scanProject(options.workspaceRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    emitScanFailure('nav', options.workspaceRoot, io, message, asJson);
    return { exitCode: 3, truncated: false };
  }

  const modelRevision = computeModelRevision(scan);
  let map = buildUiNavigationMap(options.workspaceRoot, scan);
  if (parsed.viewId) {
    map = filterUiNavigationMap(map, parsed.viewId);
  }

  const payload = asMermaid
  ? { map, mermaid: renderUiNavigationMermaid(map) }
  : { map, mermaid: renderUiNavigationMermaid(map) };

  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command: 'nav',
      modelRevision,
      workspaceRoot: scan.workspaceRoot,
      truncated: false,
      ok: true,
      error: null,
      data: payload,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return { exitCode: 0, truncated: false };
  }

  let rawText: string;
  if (asMermaid) {
    rawText = payload.mermaid;
  } else if (options.format === 'md') {
    rawText = formatNavSummaryText(map);
  } else {
    rawText = formatNavSummaryText(map);
  }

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