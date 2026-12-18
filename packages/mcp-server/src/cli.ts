#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { parseMcpCliArgs, printUsage } from './parse-args.js';
import { createJmixNavigatorMcpServer } from './server.js';

export async function runMcpServerCli(argv: string[]): Promise<number> {
  const parsed = parseMcpCliArgs(argv);

  if (parsed.usageError) {
    console.error(`Error: ${parsed.usageError}\n`);
    console.error(printUsage());
    return 2;
  }

  if (parsed.help) {
    console.error(printUsage());
    return 0;
  }

  const workspaceRoot = parsed.workspace!;
  console.error(`jmix-navigator-mcp: workspace ${workspaceRoot}`);

  const server = createJmixNavigatorMcpServer(workspaceRoot);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return 0;
}

async function main(): Promise<void> {
  const code = await runMcpServerCli(process.argv.slice(2));
  if (code !== 0) {
    process.exit(code);
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) {
  void main();
}