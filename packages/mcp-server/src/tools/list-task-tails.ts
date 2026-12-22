import { SCHEMA_VERSION, scanTasks, type TaskTailEntry } from '@jmix-navigator/core';

import { buildMcpEnvelope } from '../envelope.js';
import { paginateArray } from '../pagination.js';
import { mcpToolError, mcpToolSuccess } from '../tool-result.js';
import type { SnapshotView } from '../snapshot-cache.js';
import { normalizeTasksDir, TASKS_DIR_INVALID_MESSAGE } from './tasks-common.js';

export interface ListTaskTailsInput {
  dir?: string;
  limit?: number;
  cursor?: string;
}

export interface ListTaskTailsData {
  tasksDir: string;
  items: TaskTailEntry[];
  total: number;
  nextCursor: string | null;
}

export function runListTaskTails(
  snapshotView: SnapshotView,
  input: ListTaskTailsInput,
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
      } satisfies ListTaskTailsData,
    });
    return mcpToolError(
      envelope,
      `INVALID_ARGUMENT: ${TASKS_DIR_INVALID_MESSAGE}`,
      workspaceRoot,
    );
  }
  const tasksDir = dirParsed.tasksDir;
  const scan = scanTasks(workspaceRoot, { tasksDir });
  const tails = scan.tails;

  const paged = paginateArray(
    tails,
    snapshotView.modelRevision,
    {
      tool: 'list_task_tails',
      filters: { dir: tasksDir },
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
        total: tails.length,
        nextCursor: null,
      } satisfies ListTaskTailsData,
    });
    return mcpToolError(envelope, paged.cursorError, workspaceRoot);
  }

  const data: ListTaskTailsData = {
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

  const lines = [`list_task_tails: ${paged.page.items.length} of ${paged.page.total} open tail(s)`];
  if (paged.page.truncated) {
    lines.push('(more pages available; pass nextCursor)');
  }

  return mcpToolSuccess(envelope, lines.join('\n'), workspaceRoot);
}