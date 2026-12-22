export interface ParsedTasksListArgs {
  mode: 'list';
  tasksDir?: string;
  openOnly: boolean;
  tailsOnly: boolean;
  usageError?: string;
}

export interface ParsedTasksShowArgs {
  mode: 'show';
  file: string;
  tasksDir?: string;
  usageError?: string;
}

export type ParsedTasksArgs = ParsedTasksListArgs | ParsedTasksShowArgs;

export function parseTasksArgs(commandArgs: string[]): ParsedTasksArgs {
  const args = [...commandArgs];
  if (args[0] === 'show') {
    args.shift();
    return parseShowArgs(args);
  }
  return parseListArgs(args);
}

function parseShowArgs(args: string[]): ParsedTasksShowArgs {
  let tasksDir: string | undefined;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--dir') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { mode: 'show', file: '', usageError: 'missing value for --dir' };
      }
      tasksDir = value;
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      return { mode: 'show', file: '', usageError: `unknown option for tasks show: ${arg}` };
    }
    positional.push(arg);
  }

  if (positional.length !== 1) {
    return { mode: 'show', file: '', usageError: 'tasks show requires exactly one <file> argument' };
  }

  return { mode: 'show', file: positional[0]!, tasksDir };
}

function parseListArgs(args: string[]): ParsedTasksListArgs {
  let tasksDir: string | undefined;
  let openOnly = false;
  let tailsOnly = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!;
    if (arg === '--dir') {
      const value = args[i + 1];
      if (!value || value.startsWith('-')) {
        return { mode: 'list', openOnly, tailsOnly, usageError: 'missing value for --dir' };
      }
      tasksDir = value;
      i += 1;
      continue;
    }
    if (arg === '--open') {
      openOnly = true;
      continue;
    }
    if (arg === '--tails') {
      tailsOnly = true;
      continue;
    }
    if (arg.startsWith('-')) {
      return { mode: 'list', openOnly, tailsOnly, usageError: `unknown option for tasks: ${arg}` };
    }
    return { mode: 'list', openOnly, tailsOnly, usageError: `unexpected argument: ${arg}` };
  }

  return { mode: 'list', openOnly, tailsOnly, tasksDir };
}