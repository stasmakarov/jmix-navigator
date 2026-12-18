import path from 'node:path';

import { resolveMcpNodeCommand } from './node-command.js';

export function bundledMcpCliPath(extensionPath: string): string {
  return path.join(extensionPath, 'dist', 'mcp-server', 'cli.js');
}

export interface BundledMcpLaunch {
  command: string;
  args: string[];
}

export function buildBundledMcpLaunch(
  extensionPath: string,
  workspaceRoot: string,
): BundledMcpLaunch {
  const cliPath = bundledMcpCliPath(extensionPath);
  return {
    command: resolveMcpNodeCommand(),
    args: [cliPath, '--workspace', workspaceRoot],
  };
}