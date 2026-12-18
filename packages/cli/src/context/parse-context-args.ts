export interface ParsedContextArgs {
  usageError?: string;
  subject?: string;
  target?: string;
  extraPositional?: boolean;
}

export function parseContextArgs(commandArgs: string[]): ParsedContextArgs {
  if (commandArgs.length === 0) {
    return { usageError: 'context requires a subject (e.g. entity)' };
  }

  const subject = commandArgs[0]!;
  const rest = commandArgs.slice(1);

  if (rest.length > 1) {
    return { extraPositional: true, subject };
  }

  if (subject !== 'entity') {
    return {
      usageError: `unknown context subject: ${subject} (only "entity" is supported)`,
      subject,
    };
  }

  const target = rest[0]?.trim();
  if (!target) {
    return { usageError: 'context entity requires a target name or id', subject };
  }

  return { subject, target };
}