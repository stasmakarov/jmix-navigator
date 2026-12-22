import type { TaskManualStatus } from '@jmix-navigator/core';

export type StatusOverrideAction = 'hold' | 'dropped' | 'clear';

export interface StatusLineEdit {
  /** 0-based line index in the document. */
  line: number;
  /** Full replacement text for the line (without trailing newline). */
  text: string;
}

export function stripLeadingUtf8Bom(raw: string): string {
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

function normalizeFrontmatterOpener(line: string): string {
  return stripLeadingUtf8Bom(line);
}

function frontmatterClosingLineIndex(lines: string[]): number | null {
  if (normalizeFrontmatterOpener(lines[0] ?? '') !== '---') {
    return null;
  }
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i] === '---') {
      return i;
    }
  }
  return null;
}

export function findFrontmatterStatusLine(raw: string): StatusLineEdit | null {
  const lines = raw.split(/\r?\n/);
  const closing = frontmatterClosingLineIndex(lines);
  if (closing === null) {
    return null;
  }
  for (let i = 1; i < closing; i += 1) {
    const line = lines[i]!;
    if (/^status:\s*/i.test(line)) {
      return { line: i, text: line };
    }
  }
  return null;
}

export type StatusOverridePlan =
  | { mode: 'replace'; line: number; text: string }
  | { mode: 'insert'; beforeLine: number; text: string }
  | { mode: 'delete'; line: number }
  | { mode: 'noop' };

export function planStatusOverrideEdit(raw: string, action: StatusOverrideAction): StatusOverridePlan {
  const existing = findFrontmatterStatusLine(raw);
  if (action === 'clear') {
    if (!existing) {
      return { mode: 'noop' };
    }
    return { mode: 'delete', line: existing.line };
  }
  const value: TaskManualStatus = action;
  const newLine = `status: ${value}`;
  if (existing) {
    return { mode: 'replace', line: existing.line, text: newLine };
  }
  const lines = raw.split(/\r?\n/);
  const closing = frontmatterClosingLineIndex(lines);
  if (closing === null) {
    return { mode: 'noop' };
  }
  return { mode: 'insert', beforeLine: closing, text: newLine };
}

export function annotateTailLineWithFollowUp(
  lineText: string,
  newRelativeFile: string,
): string {
  const trimmed = lineText.trimEnd();
  if (trimmed.includes('→')) {
    return trimmed;
  }
  return `${trimmed} → ${newRelativeFile}`;
}