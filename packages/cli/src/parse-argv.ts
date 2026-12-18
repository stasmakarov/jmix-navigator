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

interface GlobalArgvState {
  help: boolean;
  root?: string;
  json: boolean;
  md: boolean;
  maxChars?: number;
}

export function parseArgv(argv: string[]): ParsedArgv {
  const state: GlobalArgvState = {
    help: false,
    json: false,
    md: false,
  };
  const commandArgs: string[] = [];
  let command: string | undefined;
  let commandSeen = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    const consumed = consumeGlobalOption(argv, i, state);
    if (consumed > 0) {
      i += consumed - 1;
      continue;
    }

    if (commandSeen) {
      commandArgs.push(arg);
      continue;
    }

    if (arg.startsWith('-')) {
      throw new ArgvUsageError(`unknown option: ${arg}`);
    }

    command = arg;
    commandSeen = true;
  }

  if (state.json && state.md) {
    throw new ArgvUsageError('--json and --md are mutually exclusive');
  }

  let format: OutputFormat = 'text';
  if (state.json) {
    format = 'json';
  } else if (state.md) {
    format = 'md';
  }

  return {
    help: state.help,
    root: state.root,
    format,
    maxChars: state.maxChars,
    command,
    commandArgs,
  };
}

/** Returns how many argv slots were consumed (1 or 2), or 0 if not a global option. */
function consumeGlobalOption(argv: string[], index: number, state: GlobalArgvState): number {
  const arg = argv[index]!;

  if (arg === '--help' || arg === '-h') {
    state.help = true;
    return 1;
  }

  if (arg === '--json') {
    state.json = true;
    return 1;
  }
  if (arg === '--md') {
    state.md = true;
    return 1;
  }
  if (arg === '--root') {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('-')) {
      throw new ArgvUsageError('missing value for --root');
    }
    state.root = value;
    return 2;
  }
  if (arg === '--max-chars') {
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('-')) {
      throw new ArgvUsageError('missing value for --max-chars');
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      throw new ArgvUsageError('--max-chars requires a non-negative integer');
    }
    state.maxChars = parsed;
    return 2;
  }

  return 0;
}