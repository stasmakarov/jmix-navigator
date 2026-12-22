import type { ScanTasksResult, TaskChainSummary, TaskRecord } from '@jmix-navigator/core';

/** CLI/MCP-safe view: relative paths only (no absolute workspace paths). */
export interface TasksListData {
  tasksDir: string;
  tasks: TaskRecord[];
  chains: TaskChainSummary[];
  tails: ScanTasksResult['tails'];
}

export interface TaskShowData {
  task: TaskRecord;
  chain: TaskChainSummary | null;
}

export function buildTasksListData(
  scan: ScanTasksResult,
  options: { openOnly: boolean; tailsOnly: boolean },
): TasksListData {
  let tasks = scan.tasks;
  if (options.openOnly) {
    tasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'dropped');
  }
  if (options.tailsOnly) {
    tasks = tasks.filter((t) => t.openTailCount > 0);
  }

  const taskFiles = new Set(tasks.map((t) => t.file));
  const chains = scan.chains
    .filter((c) => c.files.some((f) => taskFiles.has(f)))
    .map((c) => ({
      ...c,
      files: c.files.filter((f) => taskFiles.has(f)),
      count: c.files.filter((f) => taskFiles.has(f)).length,
      status: c.status,
    }));

  const tails = options.tailsOnly
    ? scan.tails
    : scan.tails.filter((tail) => taskFiles.has(tail.file));

  return {
    tasksDir: scan.tasksDir,
    tasks,
    chains,
    tails,
  };
}

export function buildTaskShowData(
  task: TaskRecord,
  scan: ScanTasksResult,
): TaskShowData {
  const chain =
    scan.chains.find((c) => c.rootFile === task.chainRoot && c.files.includes(task.file)) ??
    null;
  return { task, chain };
}