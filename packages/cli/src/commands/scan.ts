import fs from 'node:fs/promises';
import path from 'node:path';

import type { CliIo } from '../io.js';

import { formatScanSummary, scanProject } from '@jmix-navigator/core';

export interface ScanCliOptions {
  path?: string;
  json: boolean;
  help: boolean;
}

export function printScanUsage(io: CliIo): void {
  io.stderr(
    [
      'jmix-navigator scan — debug full project scan (raw ProjectScanResult or text summary)',
      '',
      'Usage:',
      '  jmix-navigator scan <path>',
      '  jmix-navigator scan <path> --json',
      '  npm run scan -- <path>',
      '  npm run -s scan -- <path> --json',
      '',
      'Arguments:',
      '  <path>    Project directory (relative to the current working directory)',
      '',
      'Options:',
      '  --json    Write ProjectScanResult as pretty-printed JSON to stdout (not the CLI envelope)',
      '  -h, --help  Show this help',
      '',
      'Note: scan does not use --root or the versioned JSON envelope used by other commands.',
      '',
    ].join('\n'),
  );
}

export function parseScanArgv(argv: string[]): ScanCliOptions {
  let scanPath: string | undefined;
  let json = false;
  let help = false;

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    }
    if (scanPath !== undefined) {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }
    scanPath = arg;
  }

  return { path: scanPath, json, help };
}

async function resolveScanDirectory(
  rawPath: string | undefined,
  io: CliIo,
): Promise<string | null> {
  if (!rawPath) {
    io.stderr('Error: missing required <path> argument.\n');
    printScanUsage(io);
    return null;
  }

  const resolved = path.resolve(io.cwd(), rawPath);
  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    io.stderr(`Error: path does not exist: ${resolved}\n`);
    return null;
  }

  if (!stat.isDirectory()) {
    io.stderr(`Error: path is not a directory: ${resolved}\n`);
    return null;
  }

  return resolved;
}

/** Legacy debug scan: full ProjectScanResult JSON or text summary; no CLI envelope. */
export async function runScanCommand(argv: string[], io: CliIo): Promise<number> {
  let options: ScanCliOptions;
  try {
    options = parseScanArgv(argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`Error: ${message}\n`);
    printScanUsage(io);
    return 1;
  }

  if (options.help) {
    printScanUsage(io);
    return 0;
  }

  const directory = await resolveScanDirectory(options.path, io);
  if (!directory) {
    return 1;
  }

  const started = performance.now();
  const result = await scanProject(directory);
  const durationMs = performance.now() - started;

  if (options.json) {
    io.stdout(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    io.stdout(formatScanSummary(result, durationMs));
  }

  return 0;
}