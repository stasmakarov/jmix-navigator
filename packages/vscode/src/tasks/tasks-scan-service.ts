import {
  createNodeGitFactsProvider,
  scanTasks,
  type ScanTasksResult,
} from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { TASKS_DIR_CONFIG } from './constants.js';
import { getWorkspaceRootPath } from '../workspace/workspace-root.js';

export class TasksScanService implements vscode.Disposable {
  private readonly _onDidChange = new vscode.EventEmitter<ScanTasksResult | undefined>();
  readonly onDidChange = this._onDidChange.event;

  private snapshot: ScanTasksResult | undefined;

  dispose(): void {
    this._onDidChange.dispose();
  }

  getSnapshot(): ScanTasksResult | undefined {
    return this.snapshot;
  }

  readTasksDir(): string {
    return (
      vscode.workspace.getConfiguration().get<string>(TASKS_DIR_CONFIG) ?? 'cursor'
    );
  }

  refresh(): ScanTasksResult | undefined {
    const root = getWorkspaceRootPath();
    if (!root) {
      this.snapshot = undefined;
      this._onDidChange.fire(undefined);
      return undefined;
    }
    const tasksDir = this.readTasksDir();
    const git = createNodeGitFactsProvider(root);
    const result = scanTasks(root, { tasksDir, git });
    this.snapshot = result;
    this._onDidChange.fire(result);
    return result;
  }
}