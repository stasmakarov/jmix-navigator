import type { BranchGitFacts, TaskFrontmatter, TaskOutcomeSection, TaskStatus } from './types.js';

/** Lower rank = less advanced in the delivery workflow (used for chain rollup). */
export const TASK_STATUS_RANK: Record<TaskStatus, number> = {
  unknown: 0,
  todo: 1,
  'in-progress': 2,
  review: 3,
  'done-no-outcome': 4,
  'done-with-tails': 5,
  done: 6,
  hold: 7,
  dropped: 8,
};

export function leastAdvancedStatus(statuses: TaskStatus[]): TaskStatus {
  if (statuses.length === 0) {
    return 'unknown';
  }
  let best = statuses[0]!;
  let bestRank = TASK_STATUS_RANK[best];
  for (let i = 1; i < statuses.length; i += 1) {
    const s = statuses[i]!;
    const rank = TASK_STATUS_RANK[s];
    if (rank < bestRank) {
      best = s;
      bestRank = rank;
    }
  }
  return best;
}

export function computeTaskStatus(
  frontmatter: TaskFrontmatter,
  branch: string | undefined,
  outcome: TaskOutcomeSection,
  git: BranchGitFacts | null,
): TaskStatus {
  if (frontmatter.status === 'dropped') {
    return 'dropped';
  }
  if (frontmatter.status === 'hold') {
    return 'hold';
  }
  if (!branch) {
    return 'unknown';
  }

  const facts = git ?? {
    localExists: false,
    remoteExists: false,
    mergedIntoDefault: false,
    lastCommitIsoDate: null,
    prState: 'unknown' as const,
    changedFiles: [],
  };

  const merged = facts.prState === 'merged' || facts.mergedIntoDefault;
  if (merged) {
    if (outcome.openTails.length > 0) {
      return 'done-with-tails';
    }
    if (outcome.outcomeEmpty) {
      return 'done-no-outcome';
    }
    return 'done';
  }

  if (facts.prState === 'open') {
    return 'review';
  }

  if (facts.localExists || facts.remoteExists) {
    return 'in-progress';
  }

  return 'todo';
}