import {
  SCHEMA_VERSION,
  scanTasks,
  type TaskRecord,
  type TaskStatus,
} from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import {
  normalizeStatusFilter,
  normalizeTasksDir,
  taskMatchesOpenOnly,
  TASKS_DIR_INVALID_MESSAGE,
} from './tasks-common.js';

export interface ListTasksInput {
  dir?: string;
  status?: string | string[];
  openOnly?: boolean;
  limit?: number;
  cursor?: string;
}

export interface ListTasksData {
  tasksDir: string;
  items: TaskRecord[];
  total: number;
  nextCursor: string | null;
}

function filterTasks(
  tasks: TaskRecord[],
  options: { statuses: TaskStatus[]; openOnly: boolean },
): TaskRecord[] {
  return tasks.filter((task) => {
    if (!taskMatchesOpenOnly(task.status, options.openOnly)) {
      return false;
    }
    if (options.statuses.length > 0 && !options.statuses.includes(task.status)) {
      return false;
    }
    return true;
  });
}

export function runListTasks(
  snapshotView: SnapshotView,
  input: ListTasksInput,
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
        tasksDir: '',
        items: [],
        total: 0,
        nextCursor: null,
      } satisfies ListTasksData,
    });
    return mcpToolError(
      envelope,
      `INVALID_ARGUMENT: ${TASKS_DIR_INVALID_MESSAGE}`,
      workspaceRoot,
    );
  }
  const tasksDir = dirParsed.tasksDir;
  const openOnly = input.openOnly ?? false;
  const statusParsed = normalizeStatusFilter(input.status);
  if (!statusParsed.ok) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        tasksDir,
        items: [],
        total: 0,
        nextCursor: null,
      } satisfies ListTasksData,
    });
    return mcpToolError(envelope, `INVALID_ARGUMENT: ${statusParsed.message}`, workspaceRoot);
  }

  const scan = scanTasks(workspaceRoot, { tasksDir });
  const filtered = filterTasks(scan.tasks, {
    statuses: statusParsed.statuses,
    openOnly,
  });

  const paged = paginateArray(
    filtered,
    snapshotView.modelRevision,
    {
      tool: 'list_tasks',
      filters: {
        dir: tasksDir,
        status: statusParsed.statuses.length > 0 ? statusParsed.statuses : null,
        openOnly,
      },
    },
    {
      limit: input.limit,
      cursor: input.cursor,
    },
  );

  if (paged.cursorError) {
    const envelope = buildMcpEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      modelRevision: snapshotView.modelRevision,
      truncated: false,
      stale: snapshotView.stale,
      data: {
        tasksDir: scan.tasksDir,
        items: [],
        total: filtered.length,
        nextCursor: null,
      } satisfies ListTasksData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: ListTasksData = {
    tasksDir: scan.tasksDir,
    items: paged.page.items,
    total: paged.page.total,
    nextCursor: paged.page.nextCursor,
  };

  const envelope = buildMcpEnvelope({
    coreSchemaVersion: SCHEMA_VERSION,
    modelRevision: snapshotView.modelRevision,
    truncated: paged.page.truncated,
    stale: snapshotView.stale,
    data,
  });

  const lines = [`list_tasks: ${paged.page.items.length} of ${paged.page.total} task(s)`];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}