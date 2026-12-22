import * as vscode from 'vscode';

import {
  buildTasksTreeModel,
  chainRowDescription,
  getTasksTreeChildren,
} from './build-tasks-tree-model.js';
import { groupDefaultCollapsed } from './task-presentation.js';
import { taskStatusPresentation } from './task-presentation.js';
import type { TasksScanService } from './tasks-scan-service.js';
import type { TasksTreeNode } from './tasks-tree-types.js';

const OPEN_CMD = 'jmixNavigator.openAtLocation';

function applyPresentation(
  item: vscode.TreeItem,
  iconId: string,
  themeColorId?: string,
  description?: string,
): void {
  item.iconPath = themeColorId
    ? new vscode.ThemeIcon(iconId, new vscode.ThemeColor(themeColorId))
    : new vscode.ThemeIcon(iconId);
  if (description) {
    item.description = description;
  }
}

export class TasksTreeDataProvider
  implements vscode.TreeDataProvider<TasksTreeNode>, vscode.Disposable
{
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<TasksTreeNode | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private model = buildTasksTreeModel({
    tasksDir: 'cursor',
    tasks: [],
    chains: [],
    tails: [],
  });

  private disposables: vscode.Disposable[] = [];

  constructor(scanService: TasksScanService) {
    this.disposables.push(
      scanService.onDidChange((data) => {
        if (!data) {
          this.model = buildTasksTreeModel({
            tasksDir: 'cursor',
            tasks: [],
            chains: [],
            tails: [],
          });
        } else {
          this.model = buildTasksTreeModel(data);
        }
        this._onDidChangeTreeData.fire(undefined);
      }),
    );
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this._onDidChangeTreeData.dispose();
  }

  get badgeCount(): number | undefined {
    return this.model.badgeCount;
  }

  getTreeItem(element: TasksTreeNode): vscode.TreeItem {
    if (element.kind === 'group') {
      const collapsed = groupDefaultCollapsed(element.groupId);
      const item = new vscode.TreeItem(
        element.label,
        collapsed
          ? vscode.TreeItemCollapsibleState.Collapsed
          : vscode.TreeItemCollapsibleState.Expanded,
      );
      item.id = element.id;
      item.contextValue = element.contextValue;
      return item;
    }

    if (element.kind === 'chain') {
      const pres = taskStatusPresentation(element.status);
      const item = new vscode.TreeItem(
        element.label,
        vscode.TreeItemCollapsibleState.Collapsed,
      );
      item.id = element.id;
      item.contextValue = element.contextValue;
      applyPresentation(item, pres.iconId, pres.themeColorId, chainRowDescription(element));
      return item;
    }

    if (element.kind === 'tail') {
      const item = new vscode.TreeItem(
        element.label,
        vscode.TreeItemCollapsibleState.None,
      );
      item.id = element.id;
      item.contextValue = element.contextValue;
      applyPresentation(item, 'circle-small');
      item.command = {
        command: OPEN_CMD,
        title: 'Open tail',
        arguments: [{ file: element.file, line: element.line }],
      };
      return item;
    }

    const pres = taskStatusPresentation(element.status, element.task);
    const hasTails = element.task.openTailCount > 0;
    const item = new vscode.TreeItem(
      element.label,
      hasTails
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None,
    );
    item.id = element.id;
    item.contextValue = element.contextValue;
    applyPresentation(item, pres.iconId, pres.themeColorId, pres.description);
    item.command = {
      command: OPEN_CMD,
      title: 'Open task',
      arguments: [{ file: element.file, line: 1 }],
    };
    return item;
  }

  getChildren(element?: TasksTreeNode): TasksTreeNode[] {
    if (!element) {
      return this.model.roots;
    }
    return getTasksTreeChildren(element) ?? [];
  }
}