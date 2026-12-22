import path from 'node:path';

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

/** Stable message for rejected `dir` values (must not echo the rejected path). */
export const TASKS_DIR_INVALID_MESSAGE = 'tasks directory path is not allowed';

export function normalizeTasksDir(
  dir?: string,
): { ok: true; tasksDir: string } | { ok: false; message: string } {
  const trimmed = dir?.trim();
  if (!trimmed) {
    return { ok: true, tasksDir: 'cursor' };
  }

  if (trimmed.includes('\0')) {
    return { ok: false, message: TASKS_DIR_INVALID_MESSAGE };
  }

  const posix = trimmed.replace(/\\/g, '/');

  if (posix.startsWith('/') || posix.startsWith('//')) {
    return { ok: false, message: TASKS_DIR_INVALID_MESSAGE };
  }
  if (/^[a-zA-Z]:/.test(posix)) {
    return { ok: false, message: TASKS_DIR_INVALID_MESSAGE };
  }

  const normalized = posix.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!normalized) {
    return { ok: false, message: TASKS_DIR_INVALID_MESSAGE };
  }

  const parts = normalized.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) {
    return { ok: false, message: TASKS_DIR_INVALID_MESSAGE };
  }

  return { ok: true, tasksDir: normalized };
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

/** Whether `file` looks like an absolute path (must not appear in error payloads). */
export function isAbsoluteFileArgument(fileArg: string): boolean {
  const trimmed = fileArg.trim();
  if (!trimmed) {
    return false;
  }
  const posix = trimmed.replace(/\\/g, '/');
  return (
    path.isAbsolute(trimmed) ||
    /^[a-zA-Z]:/.test(posix) ||
    posix.startsWith('//')
  );
}