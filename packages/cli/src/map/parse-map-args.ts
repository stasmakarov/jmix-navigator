export interface ParsedMapProjectArgs {
  mode: 'project';
  usageError?: string;
}

export interface ParsedMapModulesArgs {
  mode: 'modules';
  collapseStarters: boolean;
  usageError?: string;
}

export type ParsedMapArgs = ParsedMapProjectArgs | ParsedMapModulesArgs;

export function parseMapArgs(argv: string[]): ParsedMapArgs {
  if (argv.length === 0) {
    return { mode: 'project' };
  }

  if (argv[0] === 'modules') {
    return parseModulesArgs(argv.slice(1));
  }

  if (argv[0]!.startsWith('-')) {
    return { mode: 'project', usageError: `unknown option: ${argv[0]}` };
  }

  return { mode: 'project', usageError: `unexpected argument: ${argv[0]}` };
}

function parseModulesArgs(args: string[]): ParsedMapModulesArgs {
  let collapseStarters = false;

  for (const arg of args) {
    if (arg === '--collapse-starters') {
      collapseStarters = true;
      continue;
    }
    if (arg.startsWith('-')) {
      return {
        mode: 'modules',
        collapseStarters,
        usageError: `unknown option for map modules: ${arg}`,
      };
    }
    return {
      mode: 'modules',
      collapseStarters,
      usageError: `unexpected argument for map modules: ${arg}`,
    };
  }

  return { mode: 'modules', collapseStarters };
}