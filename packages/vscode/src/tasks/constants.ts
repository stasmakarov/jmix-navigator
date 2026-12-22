export const TASKS_VIEW_ID = 'jmixNavigator.tasksTree';
export const TASKS_DIR_CONFIG = 'jmixNavigator.tasks.dir';

export type TaskGroupId =
  | 'in-progress'
  | 'review'
  | 'pending'
  | 'done-with-tails'
  | 'done'
  | 'dropped'
  | 'tails';

export const TASK_GROUP_DEFS: ReadonlyArray<{
  id: TaskGroupId;
  label: string;
  defaultCollapsed: boolean;
}> = [
  { id: 'in-progress', label: 'In Progress', defaultCollapsed: false },
  { id: 'review', label: 'In Review', defaultCollapsed: false },
  { id: 'pending', label: 'Pending', defaultCollapsed: false },
  { id: 'done-with-tails', label: 'Done with Tails', defaultCollapsed: false },
  { id: 'done', label: 'Done', defaultCollapsed: true },
  { id: 'dropped', label: 'Dropped', defaultCollapsed: true },
  { id: 'tails', label: 'Tails', defaultCollapsed: false },
];

export const JMIX_TASKS_RULE_REL = '.cursor/rules/jmix-tasks.mdc';
export const JMIX_TASKS_RULE_GENERATOR_ID = 'jmix-navigator-tasks-rule-v1';