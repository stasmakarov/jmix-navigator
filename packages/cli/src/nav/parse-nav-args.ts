export type NavOutputFormat = 'json' | 'mermaid';

export interface ParsedNavArgs {
  viewId?: string;
  commandFormat?: NavOutputFormat;
  usageError?: string;
  extraPositional?: string;
}

export function parseNavArgs(commandArgs: string[]): ParsedNavArgs {
  let viewId: string | undefined;
  let commandFormat: NavOutputFormat | undefined;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--format') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --format';
        break;
      }
      if (value !== 'json' && value !== 'mermaid') {
        usageError = `--format must be json or mermaid, got: ${value}`;
        break;
      }
      commandFormat = value;
      continue;
    }

    if (arg === '--view') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --view';
        break;
      }
      viewId = value;
      continue;
    }

    if (arg.startsWith('-')) {
      usageError = `unknown option: ${arg}`;
      break;
    }

    extraPositional = arg;
    break;
  }

  return { viewId, commandFormat, extraPositional, usageError };
}