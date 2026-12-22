import type { TaskRecord, TaskStatus } from '@jmix-navigator/core';

import type { TaskGroupId } from './constants.js';

export type TasksTreeNodeKind = 'group' | 'chain' | 'task' | 'tail';

interface TasksTreeNodeBase {
  id: string;
  kind: TasksTreeNodeKind;
  label: string;
  contextValue?: string;
}

export interface TasksGroupTreeNode extends TasksTreeNodeBase {
  kind: 'group';
  groupId: TaskGroupId;
}

export interface TasksChainTreeNode extends TasksTreeNodeBase {
  kind: 'chain';
  chainRoot: string;
  status: TaskStatus;
  taskCount: number;
}

export interface TasksTaskTreeNode extends TasksTreeNodeBase {
  kind: 'task';
  file: string;
  status: TaskStatus;
  task: TaskRecord;
}

export interface TasksTailTreeNode extends TasksTreeNodeBase {
  kind: 'tail';
  file: string;
  /** 1-based line in the task markdown file. */
  line: number;
  tailText: string;
  parentTask?: TaskRecord;
}

export type TasksTreeNode =
  | TasksGroupTreeNode
  | TasksChainTreeNode
  | TasksTaskTreeNode
  | TasksTailTreeNode;

export interface TasksTreeModel {
  roots: TasksTreeNode[];
  nodeById: Map<string, TasksTreeNode>;
  badgeCount: number | undefined;
}