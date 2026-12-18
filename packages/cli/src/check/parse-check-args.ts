export interface ParsedCheckArgs {
  usageError?: string;
  ruleValues: string[];
  includeScanIssues: boolean;
  changedSince?: string;
}

export function parseCheckArgs(argv: string[]): ParsedCheckArgs {
  const ruleValues: string[] = [];
  let includeScanIssues = false;
  let changedSince: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg === '--include-scan-issues') {
      includeScanIssues = true;
      continue;
    }

    if (arg === '--rule') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) {
        return { usageError: 'missing value for --rule', ruleValues, includeScanIssues };
      }
      ruleValues.push(value);
      i += 1;
      continue;
    }

    if (arg === '--changed-since') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('-')) {
        return {
          usageError: 'missing value for --changed-since',
          ruleValues,
          includeScanIssues,
        };
      }
      changedSince = value;
      i += 1;
      continue;
    }

    if (arg.startsWith('-')) {
      return { usageError: `unknown option: ${arg}`, ruleValues, includeScanIssues };
    }

    return {
      usageError: 'check accepts no positional arguments',
      ruleValues,
      includeScanIssues,
    };
  }

  return { ruleValues, includeScanIssues, changedSince };
}