export type OutputFormat = 'text' | 'json' | 'md';

export interface ParsedArgv {
  help: boolean;
  root?: string;
  format: OutputFormat;
  maxChars?: number;
  command?: string;
  commandArgs: string[];
}

export class ArgvUsageError extends Error {
  readonly name = 'ArgvUsageError';
}

export function parseArgv(argv: string[]): ParsedArgv {
  let help = false;
  let root: string | undefined;
  let json = false;
  let md = false;
  let maxChars: number | undefined;
  let command: string | undefined;
  const commandArgs: string[] = [];
  let commandSeen = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }

    if (!commandSeen) {
      if (arg === '--json') {
        json = true;
        continue;
      }
      if (arg === '--md') {
        md = true;
        continue;
      }
      if (arg === '--root') {
        const value = argv[++i];
        if (value === undefined || value.startsWith('-')) {
          throw new ArgvUsageError('missing value for --root');
        }
        root = value;
        continue;
      }
      if (arg === '--max-chars') {
        const value = argv[++i];
        if (value === undefined || value.startsWith('-')) {
          throw new ArgvUsageError('missing value for --max-chars');
        }
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
          throw new ArgvUsageError('--max-chars requires a non-negative integer');
        }
        maxChars = parsed;
        continue;
      }
      if (arg.startsWith('-')) {
        throw new ArgvUsageError(`unknown option: ${arg}`);
      }
      command = arg;
      commandSeen = true;
      continue;
    }

    commandArgs.push(arg);
  }

  if (json && md) {
    throw new ArgvUsageError('--json and --md are mutually exclusive');
  }

  let format: OutputFormat = 'text';
  if (json) {
    format = 'json';
  } else if (md) {
    format = 'md';
  }

  return { help, root, format, maxChars, command, commandArgs };
}