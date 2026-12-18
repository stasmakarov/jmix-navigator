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
      '',
      'Exit codes:',
      '  0  success',
      '  1  command-specific failure',
      '  2  usage error',
      '  3  cannot scan (missing root, not a directory, scan threw)',
      '',
    ].join('\n'),
  );
}