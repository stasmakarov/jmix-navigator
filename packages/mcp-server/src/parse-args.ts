import fs from 'node:fs';
import path from 'node:path';

export interface ParsedMcpCliArgs {
  workspace?: string;
  help?: boolean;
  usageError?: string;
}

export function printUsage(): string {
  return `jmix-navigator-mcp — read-only Jmix Navigator MCP server (stdio)

Usage:
  jmix-navigator-mcp --workspace <path>

Options:
  --workspace <path>  Jmix workspace root (required, directory)
  -h, --help          Show this help on stderr and exit 0

MCP JSON-RPC is written only to stdout; logs use stderr.
`;
}

export function parseMcpCliArgs(argv: string[]): ParsedMcpCliArgs {
  let workspace: string | undefined;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '-h' || arg === '--help') {
      help = true;
      continue;
    }
    if (arg === '--workspace') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        return { usageError: '--workspace requires a directory path' };
      }
      workspace = value;
      i++;
      continue;
    }
    if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length);
      if (!value) {
        return { usageError: '--workspace requires a directory path' };
      }
      workspace = value;
      continue;
    }
    return { usageError: `Unknown argument: ${arg}` };
  }

  if (help) {
    return { help: true };
  }

  if (!workspace) {
    return { usageError: 'Missing required option --workspace <path>' };
  }

  let resolved: string;
  try {
    resolved = fs.realpathSync(path.resolve(workspace));
  } catch {
    return { usageError: `Workspace path does not exist: ${workspace}` };
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return { usageError: `Cannot stat workspace path: ${resolved}` };
  }

  if (!stat.isDirectory()) {
    return { usageError: `--workspace must be a directory: ${workspace}` };
  }

  return { workspace: resolved };
}