export type ContextSubject = 'entity' | 'view';

export interface ParsedContextArgs {
  usageError?: string;
  subject?: ContextSubject;
  target?: string;
  extraPositional?: boolean;
}

const SUPPORTED_SUBJECTS: ContextSubject[] = ['entity', 'view'];

export function parseContextArgs(commandArgs: string[]): ParsedContextArgs {
  if (commandArgs.length === 0) {
    return { usageError: 'context requires a subject (e.g. entity, view)' };
  }

  const subjectRaw = commandArgs[0]!;
  const rest = commandArgs.slice(1);

  if (rest.length > 1) {
    return { extraPositional: true, subject: subjectRaw as ContextSubject };
  }

  if (!SUPPORTED_SUBJECTS.includes(subjectRaw as ContextSubject)) {
    return {
      usageError: `unknown context subject: ${subjectRaw} (supported: ${SUPPORTED_SUBJECTS.join(', ')})`,
      subject: subjectRaw as ContextSubject,
    };
  }

  const subject = subjectRaw as ContextSubject;
  const target = rest[0]?.trim();
  if (!target) {
    return { usageError: `context ${subject} requires a target name or id`, subject };
  }

  return { subject, target };
}