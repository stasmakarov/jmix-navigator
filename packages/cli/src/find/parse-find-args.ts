import type { FindKindFilter } from '@jmix-navigator/core';

const ALLOWED_KINDS = new Set<FindKindFilter>([
  'entity',
  'view',
  'role',
  'enum',
  'menu',
  'message',
  'all',
]);

export interface ParsedFindArgs {
  query?: string;
  kind: FindKindFilter;
  moduleName?: string;
  limit: number;
  exact: boolean;
  /** Unexpected positional after query. */
  extraPositional?: string;
  /** Unknown --flag or invalid flag value. */
  usageError?: string;
}

export function parseFindArgs(commandArgs: string[]): ParsedFindArgs {
  let query: string | undefined;
  let kind: FindKindFilter = 'all';
  let moduleName: string | undefined;
  let limit = 50;
  let exact = false;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--exact') {
      exact = true;
      continue;
    }

    if (arg === '--kind') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --kind';
        break;
      }
      if (!ALLOWED_KINDS.has(value as FindKindFilter)) {
        usageError = `unknown kind: ${value}`;
        break;
      }
      kind = value as FindKindFilter;
      continue;
    }

    if (arg === '--module') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --module';
        break;
      }
      moduleName = value;
      continue;
    }

    if (arg === '--limit') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --limit';
        break;
      }
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 1 || !Number.isInteger(parsed)) {
        usageError = '--limit requires a positive integer';
        break;
      }
      limit = parsed;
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

  return { query, kind, moduleName, limit, exact, extraPositional, usageError };
}

export function isQueryMissing(query: string | undefined): boolean {
  return query === undefined || query.length === 0;
}