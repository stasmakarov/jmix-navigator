export type TaskManualStatus = 'dropped' | 'hold';

export type TaskStatus =
  | 'todo'
  | 'in-progress'
  | 'review'
  | 'done'
  | 'done-with-tails'
  | 'done-no-outcome'
  | 'hold'
  | 'dropped'
  | 'unknown';

export type TaskPrState = 'open' | 'merged' | 'unknown';

export interface TaskFrontmatter {
  branch?: string;
  base?: string;
  parent?: string;
  status?: TaskManualStatus;
}

export interface TaskChecklistItem {
  /** 1-based line number in the task markdown file. */
  line: number;
  text: string;
}

export interface TaskOutcomeSection {
  prUrls: string[];
  commitHashes: string[];
  checked: TaskChecklistItem[];
  openTails: TaskChecklistItem[];
  /** Non-empty free text inside ## Итог (excluding PR / commits / checklist lines). */
  bodyText: string;
  outcomeEmpty: boolean;
  /** False when the ## Итог heading is missing. */
  hasOutcomeSection: boolean;
}

export interface ParsedTaskDocument {
  relativeFile: string;
  title: string;
  frontmatter: TaskFrontmatter;
  /** Branch from frontmatter or body inference. */
  branch: string | undefined;
  body: string;
  outcome: TaskOutcomeSection;
}

export interface BranchGitFacts {
  localExists: boolean;
  remoteExists: boolean;
  mergedIntoDefault: boolean;
  lastCommitIsoDate: string | null;
  prState: TaskPrState;
  changedFiles: string[];
}

export interface GitFactsProvider {
  getDefaultBranch(): string | null;
  getBranchFacts(branch: string, base?: string): BranchGitFacts;
}

export interface TaskRecord {
  file: string;
  title: string;
  branch: string | null;
  base: string | null;
  parent: string | null;
  status: TaskStatus;
  outcome: TaskOutcomeSection;
  git: BranchGitFacts | null;
  openTailCount: number;
  chainRoot: string;
}

export interface TaskChainSummary {
  rootFile: string;
  files: string[];
  count: number;
  status: TaskStatus;
}

export interface TaskTailEntry {
  file: string;
  title: string;
  branch: string | null;
  line: number;
  text: string;
}

export interface ScanTasksResult {
  tasksDir: string;
  tasks: TaskRecord[];
  chains: TaskChainSummary[];
  tails: TaskTailEntry[];
}

export interface ScanTasksOptions {
  tasksDir?: string;
  git?: GitFactsProvider;
}