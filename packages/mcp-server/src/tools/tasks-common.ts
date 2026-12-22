import type { TaskStatus } from '@jmix-navigator/core';

const ALL_TASK_STATUSES: TaskStatus[] = [
  'todo',
  'in-progress',
  'review',
  'done',
  'done-with-tails',
  'done-no-outcome',
  'hold',
  'dropped',
  'unknown',
];

export type TaskToolErrorCode = 'NOT_FOUND' | 'INVALID_ARGUMENT' | 'EXCLUDED';

export function normalizeTasksDir(dir?: string): string {
  const trimmed = dir?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'cursor';
}

export function normalizeStatusFilter(
  status?: string | string[],
): { ok: true; statuses: TaskStatus[] } | { ok: false; message: string } {
  if (status === undefined) {
    return { ok: true, statuses: [] };
  }
  const raw = Array.isArray(status) ? status : [status];
  const statuses: TaskStatus[] = [];
  for (const item of raw) {
    const value = item.trim();
    if (!value) {
      return { ok: false, message: 'status filter must not contain empty values' };
    }
    if (!(ALL_TASK_STATUSES as string[]).includes(value)) {
      return { ok: false, message: `unknown task status: ${value}` };
    }
    if (!statuses.includes(value as TaskStatus)) {
      statuses.push(value as TaskStatus);
    }
  }
  return { ok: true, statuses };
}

export function taskMatchesOpenOnly(status: TaskStatus, openOnly: boolean): boolean {
  if (!openOnly) {
    return true;
  }
  return status !== 'done' && status !== 'dropped';
}