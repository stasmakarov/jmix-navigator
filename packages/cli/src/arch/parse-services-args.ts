export interface ParsedServicesArgs {
  beanName?: string;
  usageError?: string;
}

export function parseServicesArgs(argv: string[]): ParsedServicesArgs {
  let beanName: string | undefined;

  for (const arg of argv) {
    if (arg === '--json' || arg === '--md') {
      continue;
    }
    if (arg.startsWith('-')) {
      return { beanName, usageError: `unknown option for services: ${arg}` };
    }
    if (beanName !== undefined) {
      return { beanName, usageError: `unexpected argument for services: ${arg}` };
    }
    beanName = arg;
  }

  return { beanName };
}