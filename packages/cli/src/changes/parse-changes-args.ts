export type ChangesOutputFormat = 'markdown' | 'json';

export interface ParsedChangesArgs {
  baseRef?: string;
  headRef?: string;
  commandFormat?: ChangesOutputFormat;
  usageError?: string;
  extraPositional?: string;
}

export function parseChangesArgs(commandArgs: string[]): ParsedChangesArgs {
  let baseRef: string | undefined;
  let headRef: string | undefined;
  let commandFormat: ChangesOutputFormat | undefined;
  const positionals: string[] = [];
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--format') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --format';
        break;
      }
      if (value !== 'markdown' && value !== 'json') {
        usageError = `--format must be markdown or json, got: ${value}`;
        break;
      }
      commandFormat = value;
      continue;
    }

    if (arg.startsWith('--')) {
      usageError = `unknown option: ${arg}`;
      break;
    }

    positionals.push(arg);
  }

  if (!usageError) {
    if (positionals.length === 0) {
      usageError = 'changes requires <baseRef>';
    } else if (positionals.length > 2) {
      usageError = 'changes accepts at most two refs: <baseRef> [headRef]';
    } else {
      baseRef = positionals[0];
      headRef = positionals[1];
    }
  }

  return {
    baseRef,
    headRef,
    commandFormat,
    extraPositional: positionals.length > 2 ? positionals[2] : undefined,
    usageError,
  };
}