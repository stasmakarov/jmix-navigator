import fs from 'node:fs/promises';
import path from 'node:path';

import { runArchCommand } from './commands/arch.js';
import { runCheckCommand } from './commands/check.js';
import { runContextCommand } from './commands/context.js';
import { runFindCommand } from './commands/find.js';
import { runMapCommand } from './commands/map.js';
import { runScanCommand } from './commands/scan.js';
import { runServicesCommand } from './commands/services.js';
import { runSummaryCommand } from './commands/summary.js';
import { runTasksCommand } from './commands/tasks.js';
import { runNavCommand } from './commands/nav.js';
import { runSliceCommand } from './commands/slice.js';
import { runFocusCommand } from './commands/focus.js';
import { runTablelensCommand } from './commands/tablelens.js';
import { runTermsCommand } from './commands/terms.js';
import { runTimelineCommand } from './commands/timeline.js';
import { runChangesCommand } from './commands/changes.js';
import { defaultIo, type CliIo } from './io.js';
import { ArgvUsageError, parseArgv } from './parse-argv.js';
import { printUsage } from './usage.js';

export async function resolveWorkspaceRoot(
  rawRoot: string | undefined,
  io: CliIo,
): Promise<{ root: string | null; exitCode: number }> {
  const resolved = path.resolve(rawRoot ?? io.cwd());
  try {
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) {
      io.stderr(`Error: workspace root is not a directory: ${resolved}\n`);
      return { root: null, exitCode: 3 };
    }
    return { root: resolved, exitCode: 0 };
  } catch {
    io.stderr(`Error: workspace root does not exist: ${resolved}\n`);
    return { root: null, exitCode: 3 };
  }
}

export async function runCli(argv: string[], io: CliIo = defaultIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgv(argv);
  } catch (err) {
    if (err instanceof ArgvUsageError) {
      io.stderr(`Error: ${err.message}\n`);
    } else {
      const message = err instanceof Error ? err.message : String(err);
      io.stderr(`Error: ${message}\n`);
    }
    printUsage(io);
    return 2;
  }

  if (parsed.help) {
    printUsage(io);
    return 0;
  }

  if (!parsed.command) {
    io.stderr('Error: missing required <command>\n');
    printUsage(io);
    return 2;
  }

  if (parsed.command === 'scan') {
    const scanArgv = [...parsed.commandArgs];
    // Global `--json` after `scan` is consumed by parseArgv; scan uses it for raw ProjectScanResult.
    if (parsed.format === 'json' && !scanArgv.includes('--json')) {
      scanArgv.push('--json');
    }
    return runScanCommand(scanArgv, io);
  }

  const { root, exitCode: rootCode } = await resolveWorkspaceRoot(parsed.root, io);
  if (!root) {
    return rootCode;
  }

  switch (parsed.command) {
    case 'summary': {
      const result = await runSummaryCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2) {
        io.stderr('Error: summary accepts no positional arguments\n');
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'find': {
      const result = await runFindCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2) {
        io.stderr(`Error: ${result.usageMessage ?? 'invalid find arguments'}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'context': {
      const result = await runContextCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'check': {
      const result = await runCheckCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'map': {
      const result = await runMapCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'tasks': {
      const result = await runTasksCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'arch': {
      const result = await runArchCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'services': {
      const result = await runServicesCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'nav': {
      const result = await runNavCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'slice': {
      const result = await runSliceCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'focus': {
      const result = await runFocusCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'tablelens': {
      const result = await runTablelensCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'terms': {
      const result = await runTermsCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'timeline': {
      const result = await runTimelineCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    case 'changes': {
      const result = await runChangesCommand(
        {
          workspaceRoot: root,
          format: parsed.format,
          maxChars: parsed.maxChars,
          commandArgs: parsed.commandArgs,
        },
        io,
      );
      if (result.exitCode === 2 && result.usageMessage) {
        io.stderr(`Error: ${result.usageMessage}\n`);
        printUsage(io);
      }
      return result.exitCode;
    }
    default:
      io.stderr(`Error: unknown command: ${parsed.command}\n`);
      printUsage(io);
      return 2;
  }
}