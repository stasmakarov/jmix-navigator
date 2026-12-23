export interface ParsedArchCheckArgs {
  subcommand: 'check';
  failOnError: boolean;
  usageError?: string;
}

export interface ParsedArchInitArgs {
  subcommand: 'init';
  write: boolean;
  force: boolean;
  usageError?: string;
}

export interface ParsedArchExportRulesArgs {
  subcommand: 'export-rules';
  write: boolean;
  force: boolean;
  usageError?: string;
}

export interface ParsedArchRestructuringPlanArgs {
  subcommand: 'restructuring-plan';
  usageError?: string;
}

export type ParsedArchArgs =
  | ParsedArchCheckArgs
  | ParsedArchInitArgs
  | ParsedArchExportRulesArgs
  | ParsedArchRestructuringPlanArgs
  | { subcommand?: undefined; usageError: string };

const ARCH_SUBCOMMANDS = new Set([
  'check',
  'init',
  'export-rules',
  'restructuring-plan',
]);

export function parseArchArgs(argv: string[]): ParsedArchArgs {
  if (argv.length === 0) {
    return { usageError: 'arch requires a subcommand (check | init | export-rules | restructuring-plan)' };
  }

  const head = argv[0]!;
  if (!ARCH_SUBCOMMANDS.has(head)) {
    if (head.startsWith('-')) {
      return { usageError: `unknown option before arch subcommand: ${head}` };
    }
    return { usageError: `unknown arch subcommand: ${head}` };
  }

  const rest = argv.slice(1);
  switch (head) {
    case 'check':
      return parseCheckFlags(rest);
    case 'init':
      return parseWriteFlags(rest, 'init') as ParsedArchInitArgs;
    case 'export-rules':
      return parseWriteFlags(rest, 'export-rules') as ParsedArchExportRulesArgs;
    case 'restructuring-plan':
      return parseRestructuringFlags(rest);
    default:
      return { usageError: `unknown arch subcommand: ${head}` };
  }
}

function parseCheckFlags(args: string[]): ParsedArchCheckArgs {
  let failOnError = false;
  for (const arg of args) {
    if (arg === '--fail-on-error') {
      failOnError = true;
      continue;
    }
    if (arg === '--json' || arg === '--md') {
      continue;
    }
    if (arg.startsWith('-')) {
      return { subcommand: 'check', failOnError, usageError: `unknown option for arch check: ${arg}` };
    }
    return {
      subcommand: 'check',
      failOnError,
      usageError: `unexpected argument for arch check: ${arg}`,
    };
  }
  return { subcommand: 'check', failOnError };
}

function parseWriteFlags(
  args: string[],
  subcommand: 'init' | 'export-rules',
): ParsedArchInitArgs | ParsedArchExportRulesArgs {
  let write = false;
  let force = false;
  for (const arg of args) {
    if (arg === '--write') {
      write = true;
      continue;
    }
    if (arg === '--force') {
      force = true;
      continue;
    }
    if (arg === '--json') {
      continue;
    }
    if (arg.startsWith('-')) {
      return {
        subcommand,
        write,
        force,
        usageError: `unknown option for arch ${subcommand}: ${arg}`,
      };
    }
    return {
      subcommand,
      write,
      force,
      usageError: `unexpected argument for arch ${subcommand}: ${arg}`,
    };
  }
  return { subcommand, write, force };
}

function parseRestructuringFlags(args: string[]): ParsedArchRestructuringPlanArgs {
  for (const arg of args) {
    if (arg === '--json' || arg === '--md') {
      continue;
    }
    if (arg.startsWith('-')) {
      return {
        subcommand: 'restructuring-plan',
        usageError: `unknown option for arch restructuring-plan: ${arg}`,
      };
    }
    return {
      subcommand: 'restructuring-plan',
      usageError: `unexpected argument for arch restructuring-plan: ${arg}`,
    };
  }
  return { subcommand: 'restructuring-plan' };
}