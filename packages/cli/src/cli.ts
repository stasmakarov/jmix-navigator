#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { runCli } from './run-cli.js';

async function main(): Promise<void> {
  const code = await runCli(process.argv.slice(2));
  process.exitCode = code;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  void main();
}