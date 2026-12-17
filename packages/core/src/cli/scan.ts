#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { scanProject } from '../discovery/scan-project.js';
import { formatScanSummary } from './format-scan-summary.js';

export interface ScanCliOptions {
  path?: string;
  json: boolean;
  help: boolean;
}

export interface ScanCliIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: () => string;
}

const defaultIo: ScanCliIO = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  cwd: () => process.cwd(),
};

export function printScanUsage(io: ScanCliIO = defaultIo): void {
  io.stderr(
    [
      'jmix-navigator scan — read-only Jmix project scan',
      '',
      'Usage:',
      '  npm run scan -- <path>',
      '  npm run -s scan -- <path> --json',
      '',
      'Arguments:',
      '  <path>    Project directory (relative to the current working directory)',
      '',
      'Options:',
      '  --json    Write ProjectScanResult as pretty-printed JSON to stdout',
      '  -h, --help  Show this help',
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
  io: ScanCliIO,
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

export async function runScanCli(argv: string[], io: ScanCliIO = defaultIo): Promise<number> {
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

async function main(): Promise<void> {
  const code = await runScanCli(process.argv.slice(2));
  process.exit(code);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  void main();
}