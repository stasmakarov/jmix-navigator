import type { CliIo } from './io.js';

export function printUsage(io: CliIo): void {
  io.stderr(
    [
      'jmix-navigator — read-only Jmix project navigator (headless CLI)',
      '',
      'Usage:',
      '  jmix-navigator [--root <path>] <command> [args] [options]',
      '',
      'Global options:',
      '  --root <path>     Workspace root (default: current working directory)',
      '  --json            Emit a versioned JSON envelope on stdout',
      '  --md              Emit a Markdown report on stdout',
      '  --max-chars <n>   Cap plain-text and Markdown output (truncation note appended)',
      '  -h, --help        Show this help',
      '',
      'Commands:',
      '  summary           Scan the workspace and print a concise project summary',
      '  find <query>      Search entities, views, roles, enums, menus, and messages',
      '      [--kind <kind>]     entity | view | role | enum | menu | message | all (default: all)',
      '      [--module <name>]   Limit to a Gradle module name',
      '      [--limit <n>]       Max matches (default: 50)',
      '      [--exact]           Case-sensitive whole-field match',
      '  context entity <target>',
      '                    Entity context export (Markdown by default; same filters as the extension)',
      '  context view <target>',
      '                    View context export (Markdown by default; same export hygiene as entity)',
      '',
      'Exit codes:',
      '  0  success',
      '  1  context target not found',
      '  2  usage error',
      '  3  cannot scan (missing root, not a directory, scan threw)',
      '',
    ].join('\n'),
  );
}