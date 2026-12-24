export type SliceMode = 'slice' | 'grouped-entities' | 'er';

export interface ParsedSliceArgs {
  mode: SliceMode;
  entityName?: string;
  grouped: boolean;
  usageError?: string;
  extraPositional?: string;
}

export function parseSliceArgs(commandArgs: string[]): ParsedSliceArgs {
  let grouped = false;
  let entityName: string | undefined;
  let extraPositional: string | undefined;
  let usageError: string | undefined;
  let mode: SliceMode = 'slice';
  const args = [...commandArgs];

  if (args[0] === 'grouped-entities') {
    mode = 'grouped-entities';
    args.shift();
  } else if (args[0] === 'er') {
    mode = 'er';
    args.shift();
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;

    if (arg === '--grouped') {
      grouped = true;
      continue;
    }

    if (arg === '--entity') {
      const value = args[++i];
      if (value === undefined || value.startsWith('-')) {
        usageError = 'missing value for --entity';
        break;
      }
      entityName = value;
      continue;
    }

    if (arg.startsWith('-')) {
      usageError = `unknown option: ${arg}`;
      break;
    }

    if (entityName === undefined && mode !== 'er') {
      entityName = arg;
      continue;
    }
    if (mode === 'er') {
      usageError = 'slice er accepts only --entity (no extra positional arguments)';
      break;
    }

    extraPositional = arg;
    break;
  }

  if (grouped) {
    mode = 'grouped-entities';
  }

  if (mode === 'grouped-entities' && entityName) {
    usageError = 'grouped-entities does not take an entity name (omit positional target)';
  }

  if (mode === 'er' && !entityName) {
    usageError = 'slice er requires --entity <name>';
  }

  if (mode === 'slice' && !entityName) {
    usageError = 'slice requires an entity name (or use grouped-entities / --grouped)';
  }

  return { mode, entityName, grouped, extraPositional, usageError };
}