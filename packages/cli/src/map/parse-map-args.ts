const MODULES_ROADMAP_MESSAGE =
  'map modules is not supported yet (module coupling is planned for a later roadmap phase)';

export interface ParsedMapArgs {
  usageError?: string;
  notImplementedMessage?: string;
}

export function parseMapArgs(argv: string[]): ParsedMapArgs {
  for (const arg of argv) {
    if (arg === 'modules') {
      return { notImplementedMessage: MODULES_ROADMAP_MESSAGE };
    }
    if (arg.startsWith('-')) {
      return { usageError: `unknown option: ${arg}` };
    }
    return { usageError: `unexpected argument: ${arg}` };
  }
  return {};
}