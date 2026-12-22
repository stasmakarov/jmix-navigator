import type { TaskRecord, TaskStatus } from '@jmix-navigator/core';

import type { TaskGroupId } from './constants.js';
import { TASK_GROUP_DEFS } from './constants.js';

export interface TaskStatusPresentation {
  iconId: string;
  themeColorId?: string;
  description?: string;
}

export function statusToGroupId(status: TaskStatus): TaskGroupId | null {
  switch (status) {
    case 'in-progress':
      return 'in-progress';
    case 'review':
      return 'review';
    case 'todo':
    case 'hold':
    case 'unknown':
      return 'pending';
    case 'done-with-tails':
    case 'done-no-outcome':
      return 'done-with-tails';
    case 'done':
      return 'done';
    case 'dropped':
      return 'dropped';
    default:
      return 'pending';
  }
}

function prLabelFromTask(task: TaskRecord): string | undefined {
  const url = task.outcome.prUrls[0];
  if (!url) {
    return undefined;
  }
  const m = url.match(/\/pull\/(\d+)\b/i);
  if (m) {
    return `PR #${m[1]}`;
  }
  return 'open PR';
}

function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string | undefined {
  if (!iso) {
    return undefined;
  }
  const t = Date.parse(iso);
  if (Number.isNaN(t)) {
    return undefined;
  }
  const diffMs = nowMs - t;
  if (diffMs < 0) {
    return undefined;
  }
  const min = Math.floor(diffMs / 60_000);
  if (min < 1) {
    return 'just now';
  }
  if (min < 60) {
    return `${min} min ago`;
  }
  const hours = Math.floor(min / 60);
  if (hours < 48) {
    return `${hours} h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days} d ago`;
}

function formatMergedDate(iso: string | null | undefined): string | undefined {
  if (!iso) {
    return undefined;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return undefined;
  }
  return `merged ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export function formatTaskStatusDescription(
  task: TaskRecord,
  nowMs = Date.now(),
): string | undefined {
  switch (task.status) {
    case 'in-progress': {
      const branch = task.branch ?? undefined;
      const ago = formatRelativeTime(task.git?.lastCommitIsoDate, nowMs);
      if (branch && ago) {
        return `${branch} · ${ago}`;
      }
      return branch ?? ago;
    }
    case 'review':
      return prLabelFromTask(task) ?? task.branch ?? undefined;
    case 'done-with-tails':
      return `tails: ${task.openTailCount}`;
    case 'done-no-outcome':
      return 'no outcome';
    case 'unknown':
      return 'no branch';
    case 'done':
      return formatMergedDate(task.git?.lastCommitIsoDate);
    default:
      return undefined;
  }
}

export function taskStatusPresentation(
  status: TaskStatus,
  task?: TaskRecord,
  nowMs = Date.now(),
): TaskStatusPresentation {
  const description = task ? formatTaskStatusDescription(task, nowMs) : undefined;
  switch (status) {
    case 'todo':
      return { iconId: 'circle-large-outline', description };
    case 'in-progress':
      return { iconId: 'sync', themeColorId: 'charts.blue', description };
    case 'review':
      return { iconId: 'git-pull-request', themeColorId: 'charts.purple', description };
    case 'done-with-tails':
    case 'done-no-outcome':
      return { iconId: 'pass', themeColorId: 'charts.yellow', description };
    case 'done':
      return { iconId: 'pass-filled', themeColorId: 'charts.green', description };
    case 'hold':
      return { iconId: 'debug-pause', description };
    case 'dropped':
      return { iconId: 'circle-slash', description };
    case 'unknown':
    default:
      return { iconId: 'question', description: description ?? 'no branch' };
  }
}

export function formatChainLabel(chainRootFile: string): string {
  const base = chainRootFile.replace(/^.*\//, '').replace(/-task\.md$/i, '');
  return base || chainRootFile;
}

export function formatChainDescription(count: number): string {
  return `${count} task${count === 1 ? '' : 's'}`;
}

export function computePanelBadgeCount(tasks: TaskRecord[]): number | undefined {
  const n = tasks.filter((t) => t.status === 'in-progress' || t.status === 'review').length;
  return n > 0 ? n : undefined;
}

export function groupLabel(groupId: TaskGroupId): string {
  return TASK_GROUP_DEFS.find((g) => g.id === groupId)?.label ?? groupId;
}

export function groupDefaultCollapsed(groupId: TaskGroupId): boolean {
  return TASK_GROUP_DEFS.find((g) => g.id === groupId)?.defaultCollapsed ?? false;
}