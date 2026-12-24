import { parsePositiveInt } from '../shared/parse-flags.js';

export interface ParsedFocusArgs {
  centerId?: string;
  hops: number;
  maxNodes: number;
  usageError?: string;
  extraPositional?: string;
}

export function parseFocusArgs(commandArgs: string[]): ParsedFocusArgs {
  let centerId: string | undefined;
  let hops = 1;
  let maxNodes = 80;
  let extraPositional: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < commandArgs.length; i++) {
    const arg = commandArgs[i]!;

    if (arg === '--hops') {
      const value = commandArgs[++i];
      const parsed = parsePositiveInt(value, '--hops');
      if (!parsed.ok) {
        usageError = parsed.error;
        break;
      }
      if (parsed.value !== 1 && parsed.value !== 2) {
        usageError = '--hops must be 1 or 2';
        break;
      }
      hops = parsed.value;
      continue;
    }

    if (arg === '--max-nodes') {
      const value = commandArgs[++i];
      const parsed = parsePositiveInt(value, '--max-nodes');
      if (!parsed.ok) {
        usageError = parsed.error;
        break;
      }
      maxNodes = parsed.value;
      continue;
    }

    if (arg.startsWith('-')) {
      usageError = `unknown option: ${arg}`;
      break;
    }

    if (centerId === undefined) {
      centerId = arg;
      continue;
    }

    extraPositional = arg;
    break;
  }

  if (!usageError && !centerId) {
    usageError = 'focus requires a center node id';
  }

  return { centerId, hops, maxNodes, extraPositional, usageError };
}