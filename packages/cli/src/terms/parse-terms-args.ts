import { parsePositiveInt } from '../shared/parse-flags.js';

export interface ParsedTermsArgs {
  query?: string;
  limit: number;
  usageError?: string;
  extraPositional?: string;
}

export function parseTermsArgs(commandArgs: string[]): ParsedTermsArgs {
  let query: string | undefined;
  let limit = 20;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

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

    if (query === undefined) {
      query = arg;
      continue;
    }

    extraPositional = arg;
    break;
  }

  if (!usageError && (query === undefined || query.trim().length === 0)) {
    usageError = 'terms requires a non-empty query';
  }

  return { query, limit, extraPositional, usageError };
}