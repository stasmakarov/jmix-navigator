import fs from 'node:fs';
import path from 'node:path';

import {
  SCHEMA_VERSION,
  getTaskByFile,
  resolveTaskRelativeFile,
  scanTasks,
  type TaskChainSummary,
  type TaskRecord,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import {
  normalizeTasksDir,
  TASKS_DIR_INVALID_MESSAGE,
  type TaskToolErrorCode,
} from './tasks-common.js';

export interface GetTaskInput {
  file: string;
  dir?: string;
}

export interface GetTaskErrorData {
  file?: string;
  error: { code: TaskToolErrorCode; message: string };
}

export interface GetTaskData {
  task: TaskRecord;
  chain: TaskChainSummary | null;
}

function resolveGetTaskError(
  workspaceRoot: string,
  fileArg: string,
  tasksDir: string,
): { code: TaskToolErrorCode; message: string } | null {
  const trimmed = fileArg.trim();
  if (!trimmed) {
    return { code: 'INVALID_ARGUMENT', message: 'file is required' };
  }
  if (path.isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return { code: 'INVALID_ARGUMENT', message: 'file must be a relative path inside the tasks directory' };
  }
  if (trimmed.includes('\0') || trimmed.includes('../') || trimmed === '..') {
    return { code: 'INVALID_ARGUMENT', message: 'file path is not allowed' };
  }

  const resolved = resolveTaskRelativeFile(workspaceRoot, trimmed, tasksDir);
  if (!resolved) {
    return { code: 'INVALID_ARGUMENT', message: 'file path is not allowed' };
  }

  const abs = path.join(workspaceRoot, resolved);
  let exists = false;
  try {
    exists = fs.existsSync(abs) && fs.statSync(abs).isFile();
  } catch {
    exists = false;
  }

  const task = getTaskByFile(workspaceRoot, trimmed, { tasksDir });
  if (task) {
    return null;
  }

  if (!exists) {
    return { code: 'NOT_FOUND', message: `No task matched file "${trimmed}"` };
  }

  return {
    code: 'EXCLUDED',
    message: `Task "${trimmed}" is excluded by .cursorignore or is outside the tasks directory`,
  };
}

function buildGetTaskErrorData(
  fileArg: string,
  failure: { code: TaskToolErrorCode; message: string },
): GetTaskErrorData {
  if (failure.code === 'INVALID_ARGUMENT') {
    return { error: failure };
  }
  return { file: fileArg.trim(), error: failure };
}

export function runGetTask(
  snapshotView: SnapshotView,
  input: GetTaskInput,
  workspaceRoot: string,
) {
  const dirParsed = normalizeTasksDir(input.dir);
  if (!dirParsed.ok) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        error: { code: 'INVALID_ARGUMENT', message: TASKS_DIR_INVALID_MESSAGE },
      } satisfies GetTaskErrorData,
    });
    return mcpToolError(
      envelope,
      `INVALID_ARGUMENT: ${TASKS_DIR_INVALID_MESSAGE}`,
      workspaceRoot,
    );
  }
  const tasksDir = dirParsed.tasksDir;
  const file = input.file;
  const failure = resolveGetTaskError(workspaceRoot, file, tasksDir);
  if (failure) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: buildGetTaskErrorData(file, failure),
    });
    return mcpToolError(envelope, `${failure.code}: ${failure.message}`, workspaceRoot);
  }

  const task = getTaskByFile(workspaceRoot, file.trim(), { tasksDir })!;
  const scan = scanTasks(workspaceRoot, { tasksDir });
  const chain =
    scan.chains.find((c) => c.rootFile === task.chainRoot && c.files.includes(task.file)) ?? null;

  const data: GetTaskData = { task, chain };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: false,
    stale: snapshotView.stale,
    data,
  });

  const gitHint =
    task.git && task.git.changedFiles.length > 0
      ? `; ${task.git.changedFiles.length} changed file(s)`
      : '';
  return mcpToolSuccess(
    envelope,
    `get_task: ${task.file} [${task.status}]${gitHint}`,
    workspaceRoot,
  );
}