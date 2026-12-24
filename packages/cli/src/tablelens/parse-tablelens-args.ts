export type TableLensKind = 'entity' | 'view' | 'role' | 'module' | 'all';

const KINDS = new Set<TableLensKind>(['entity', 'view', 'role', 'module', 'all']);

const ENTITY_SORT_FIELDS = new Set([
  'name',
  'module',
  'attributeCount',
  'relationCount',
  'viewCount',
  'roleCount',
  'changesetCount',
  'findingCount',
  'loc',
]);

const VIEW_SORT_FIELDS = new Set([
  'viewId',
  'module',
  'dataContainerCount',
  'actionCount',
  'roleCount',
  'findingCount',
  'loc',
]);

export interface ParsedTablelensArgs {
  kind: TableLensKind;
  sortField: string;
  limit: number;
  usageError?: string;
  extraPositional?: string;
}

export function parseTablelensArgs(commandArgs: string[]): ParsedTablelensArgs {
  let kind: TableLensKind = 'all';
  let sortField = 'name';
  let limit = 25;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--kind') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --kind';
        break;
      }
      if (!KINDS.has(value as TableLensKind)) {
        usageError = `unknown kind: ${value}`;
        break;
      }
      kind = value as TableLensKind;
      continue;
    }

    if (arg === '--sort') {
      const value = commandArgs[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --sort';
        break;
      }
      sortField = value;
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

    extraPositional = arg;
    break;
  }

  if (!usageError) {
    const allowed =
      kind === 'view' ? VIEW_SORT_FIELDS : kind === 'entity' || kind === 'all' ? ENTITY_SORT_FIELDS : null;
    if (allowed && !allowed.has(sortField)) {
      usageError = `unsupported --sort field for kind ${kind}: ${sortField}`;
    }
    if (kind === 'role' || kind === 'module') {
      if (sortField !== 'name') {
        usageError = `--sort is only supported for entity, view, or all (not ${kind})`;
      }
    }
  }

  return { kind, sortField, limit, extraPositional, usageError };
}