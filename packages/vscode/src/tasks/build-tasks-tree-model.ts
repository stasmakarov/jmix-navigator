import type { ScanTasksResult, TaskRecord } from '@jmix-navigator/core';

import { TASK_GROUP_DEFS, type TaskGroupId } from './constants.js';
import {
  computePanelBadgeCount,
  formatChainDescription,
  formatChainLabel,
  statusToGroupId,
} from './task-presentation.js';
import type {
  TasksChainTreeNode,
  TasksGroupTreeNode,
  TasksTailTreeNode,
  TasksTaskTreeNode,
  TasksTreeModel,
  TasksTreeNode,
} from './tasks-tree-types.js';

const rootChildren = new Map<string, TasksTreeNode[]>();
const chainTaskChildren = new Map<string, TasksTaskTreeNode[]>();
const taskTailChildren = new Map<string, TasksTailTreeNode[]>();

function clearChildMaps(): void {
  rootChildren.clear();
  chainTaskChildren.clear();
  taskTailChildren.clear();
}

function taskByFile(tasks: TaskRecord[]): Map<string, TaskRecord> {
  return new Map(tasks.map((t) => [t.file, t]));
}

function multiChainRoots(chains: ScanTasksResult['chains']): Set<string> {
  const roots = new Set<string>();
  for (const chain of chains) {
    if (chain.count > 1) {
      roots.add(chain.rootFile);
    }
  }
  return roots;
}

function membersOfMultiChains(
  chains: ScanTasksResult['chains'],
  byFile: Map<string, TaskRecord>,
): Set<string> {
  const files = new Set<string>();
  const roots = multiChainRoots(chains);
  for (const chain of chains) {
    if (!roots.has(chain.rootFile)) {
      continue;
    }
    for (const file of chain.files) {
      if (byFile.has(file)) {
        files.add(file);
      }
    }
  }
  return files;
}

function indexNodes(roots: TasksTreeNode[]): Map<string, TasksTreeNode> {
  const map = new Map<string, TasksTreeNode>();
  const visit = (node: TasksTreeNode): void => {
    map.set(node.id, node);
    const kids = getTasksTreeChildren(node);
    if (kids) {
      for (const child of kids) {
        visit(child);
      }
    }
  };
  for (const root of roots) {
    visit(root);
  }
  return map;
}

function buildTaskNode(task: TaskRecord): TasksTaskTreeNode {
  const node: TasksTaskTreeNode = {
    id: `task:${task.file}`,
    kind: 'task',
    label: task.title,
    file: task.file,
    status: task.status,
    task,
    contextValue: 'jmixTask',
  };
  if (task.openTailCount > 0) {
    const tails: TasksTailTreeNode[] = task.outcome.openTails.map((tail, i) => ({
      id: `tail:${task.file}:${tail.line}:${i}`,
      kind: 'tail',
      label: tail.text,
      file: task.file,
      line: tail.line,
      tailText: tail.text,
      parentTask: task,
      contextValue: 'jmixTaskTail',
    }));
    taskTailChildren.set(node.id, tails);
  }
  return node;
}

function buildChainNode(
  chain: ScanTasksResult['chains'][number],
  byFile: Map<string, TaskRecord>,
): TasksChainTreeNode {
  const rootTask = byFile.get(chain.rootFile);
  const label = rootTask?.title ?? formatChainLabel(chain.rootFile);
  const node: TasksChainTreeNode = {
    id: `chain:${chain.rootFile}`,
    kind: 'chain',
    label,
    chainRoot: chain.rootFile,
    status: chain.status,
    taskCount: chain.count,
    contextValue: 'jmixTaskChain',
  };
  const taskNodes = chain.files
    .map((f) => byFile.get(f))
    .filter((t): t is TaskRecord => t !== undefined)
    .map((t) => buildTaskNode(t));
  chainTaskChildren.set(node.id, taskNodes);
  return node;
}

function childrenForGroup(
  groupId: TaskGroupId,
  data: ScanTasksResult,
  byFile: Map<string, TaskRecord>,
  chainMembers: Set<string>,
): TasksTreeNode[] {
  const children: TasksTreeNode[] = [];

  if (groupId === 'tails') {
    for (const [i, tail] of data.tails.entries()) {
      const parent = byFile.get(tail.file);
      children.push({
        id: `tails-flat:${tail.file}:${tail.line}:${i}`,
        kind: 'tail',
        label: tail.text,
        file: tail.file,
        line: tail.line,
        tailText: tail.text,
        parentTask: parent,
        contextValue: 'jmixTaskTail',
      });
    }
    return children;
  }

  const multiRoots = multiChainRoots(data.chains);
  const chainsInGroup = data.chains.filter(
    (c) => c.count > 1 && multiRoots.has(c.rootFile) && statusToGroupId(c.status) === groupId,
  );
  chainsInGroup.sort((a, b) => a.rootFile.localeCompare(b.rootFile));
  for (const chain of chainsInGroup) {
    children.push(buildChainNode(chain, byFile));
  }

  const singletons = data.tasks
    .filter((t) => !chainMembers.has(t.file) && statusToGroupId(t.status) === groupId)
    .sort((a, b) => a.file.localeCompare(b.file));

  for (const task of singletons) {
    children.push(buildTaskNode(task));
  }

  return children;
}

export function getTasksTreeChildren(parent: TasksTreeNode): TasksTreeNode[] | undefined {
  switch (parent.kind) {
    case 'group':
      return rootChildren.get(parent.id);
    case 'chain':
      return chainTaskChildren.get(parent.id);
    case 'task':
      return taskTailChildren.get(parent.id);
    default:
      return undefined;
  }
}

export function buildTasksTreeModel(data: ScanTasksResult): TasksTreeModel {
  clearChildMaps();
  const byFile = taskByFile(data.tasks);
  const chainMembers = membersOfMultiChains(data.chains, byFile);

  const roots: TasksGroupTreeNode[] = TASK_GROUP_DEFS.map((def) => {
    const id = `group:${def.id}`;
    rootChildren.set(id, childrenForGroup(def.id, data, byFile, chainMembers));
    return {
      id,
      kind: 'group',
      groupId: def.id,
      label: def.label,
      contextValue: 'jmixTaskGroup',
    };
  });

  return {
    roots,
    nodeById: indexNodes(roots),
    badgeCount: computePanelBadgeCount(data.tasks),
  };
}

export function chainRowDescription(node: TasksChainTreeNode): string {
  return formatChainDescription(node.taskCount);
}