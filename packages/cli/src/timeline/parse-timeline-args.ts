import { parsePositiveInt } from '../shared/parse-flags.js';

export interface ParsedTimelineArgs {
  table?: string;
  limit: number;
  usageError?: string;
  extraPositional?: string;
}

export function parseTimelineArgs(commandArgs: string[]): ParsedTimelineArgs {
  let table: string | undefined;
  let limit = 50;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--table') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --table';
        break;
      }
      table = value;
      continue;
    }

    if (arg === '--limit') {
      const value = commandArgs[++i];
      const parsed = parsePositiveInt(value, '--limit');
      if (!parsed.ok) {
        usageError = parsed.error;
        break;
      }
      limit = parsed.value;
      continue;
    }

    if (arg.startsWith('-')) {
      usageError = `unknown option: ${arg}`;
      break;
    }

    extraPositional = arg;
    break;
  }

  return { table, limit, extraPositional, usageError };
}