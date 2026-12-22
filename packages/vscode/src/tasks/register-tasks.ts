import * as vscode from 'vscode';

import { TASKS_DIR_CONFIG, TASKS_VIEW_ID, JMIX_TASKS_RULE_REL } from './constants.js';
import {
  annotateTailLineWithFollowUp,
  planStatusOverrideEdit,
  type StatusOverrideAction,
} from './frontmatter-edit.js';
import {
  buildJmixTasksRuleFile,
  decideRuleOverwrite,
} from './jmix-tasks-rule.js';
import {
  followUpTaskMarkdown,
  formatCopyForAgent,
  newTaskMarkdown,
  slugFromTitle,
} from './task-templates.js';
import { TasksScanService } from './tasks-scan-service.js';
import { TasksTreeDataProvider } from './tasks-tree-provider.js';
import type { TasksTailTreeNode, TasksTaskTreeNode, TasksTreeNode } from './tasks-tree-types.js';
import { resolveContainedTaskFilePath } from './tasks-dir-path.js';
import { getWorkspaceRootPath } from '../workspace/workspace-root.js';

export interface TasksRegistration {
  scanService: TasksScanService;
  treeProvider: TasksTreeDataProvider;
  treeView: vscode.TreeView<TasksTreeNode>;
  disposables: vscode.Disposable[];
}

function workspaceFolder(): vscode.WorkspaceFolder | undefined {
  return vscode.workspace.workspaceFolders?.[0];
}

function tasksTreeNodeFromArg(arg: unknown): TasksTreeNode | undefined {
  if (!arg || typeof arg !== 'object') {
    return undefined;
  }
  const node = arg as TasksTreeNode;
  return typeof node.id === 'string' && typeof node.kind === 'string' ? node : undefined;
}

async function applyStatusOverrideToFile(
  fileRel: string,
  action: StatusOverrideAction,
): Promise<void> {
  const folder = workspaceFolder();
  if (!folder) {
    return;
  }
  const uri = vscode.Uri.joinPath(folder.uri, ...fileRel.split('/'));
  const doc = await vscode.workspace.openTextDocument(uri);
  const raw = doc.getText();
  const plan = planStatusOverrideEdit(raw, action);
  if (plan.mode === 'noop') {
    if (action !== 'clear') {
      void vscode.window.showWarningMessage('Jmix Navigator: no YAML frontmatter in task file.');
    }
    return;
  }

  const edit = new vscode.WorkspaceEdit();
  switch (plan.mode) {
    case 'replace':
      edit.replace(doc.uri, doc.lineAt(plan.line).range, plan.text);
      break;
    case 'delete':
      edit.delete(doc.uri, doc.lineAt(plan.line).rangeIncludingLineBreak);
      break;
    case 'insert':
      edit.insert(doc.uri, doc.lineAt(plan.beforeLine).range.start, `${plan.text}\n`);
      break;
    default:
      break;
  }
  const ok = await vscode.workspace.applyEdit(edit);
  if (!ok) {
    void vscode.window.showErrorMessage('Jmix Navigator: could not update task status.');
  }
}

export function registerTasksJournal(_context: vscode.ExtensionContext): TasksRegistration {
  const scanService = new TasksScanService();
  const treeProvider = new TasksTreeDataProvider(scanService);
  const treeView = vscode.window.createTreeView(TASKS_VIEW_ID, {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  });

  const disposables: vscode.Disposable[] = [scanService, treeProvider, treeView];

  const syncBadge = (): void => {
    treeView.badge = treeProvider.badgeCount
      ? { tooltip: 'In progress + in review', value: treeProvider.badgeCount }
      : undefined;
  };

  disposables.push(
    scanService.onDidChange(() => {
      syncBadge();
    }),
  );

  const refresh = (): void => {
    scanService.refresh();
    syncBadge();
  };

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.tasks.refresh', () => {
      refresh();
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.tasks.new', async () => {
      const folder = workspaceFolder();
      if (!folder) {
        void vscode.window.showWarningMessage('Jmix Navigator: open a workspace folder.');
        return;
      }
      const title = await vscode.window.showInputBox({
        prompt: 'Task title',
        placeHolder: 'Short summary',
      });
      if (!title?.trim()) {
        return;
      }
      const branch = await vscode.window.showInputBox({
        prompt: 'Git branch',
        placeHolder: 'feature/my-change',
      });
      if (!branch?.trim()) {
        return;
      }
      const slug = slugFromTitle(title);
      const fileName = `${slug}-task.md`;
      const workspaceRoot = getWorkspaceRootPath();
      if (!workspaceRoot) {
        return;
      }
      const resolved = resolveContainedTaskFilePath(
        workspaceRoot,
        scanService.readTasksDir(),
        fileName,
      );
      if (!resolved.ok) {
        void vscode.window.showErrorMessage(`Jmix Navigator: ${resolved.error}`);
        return;
      }
      const relPath = resolved.relPath;
      const uri = vscode.Uri.joinPath(folder.uri, ...relPath.split('/'));
      const content = newTaskMarkdown(title.trim(), branch.trim());
      try {
        await vscode.workspace.fs.stat(uri);
        void vscode.window.showErrorMessage(`Task file already exists: ${relPath}`);
        return;
      } catch {
        /* create */
      }
      await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf8'));
      refresh();
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: false });
    }),
  );

  disposables.push(
    vscode.commands.registerCommand(
      'jmixNavigator.tasks.copyForAgent',
      async (arg?: unknown) => {
        const node = tasksTreeNodeFromArg(arg);
        const file =
          node?.kind === 'task'
            ? node.file
            : node?.kind === 'tail'
              ? node.file
              : undefined;
        if (!file) {
          void vscode.window.showWarningMessage('Select a task in the Tasks tree.');
          return;
        }
        const folder = workspaceFolder();
        if (!folder) {
          return;
        }
        const uri = vscode.Uri.joinPath(folder.uri, ...file.split('/'));
        const doc = await vscode.workspace.openTextDocument(uri);
        const text = formatCopyForAgent(doc.getText());
        await vscode.env.clipboard.writeText(text);
        void vscode.window.showInformationMessage('Copied task text for agent.');
      },
    ),
  );

  disposables.push(
    vscode.commands.registerCommand(
      'jmixNavigator.tasks.setStatusOverride',
      async (arg?: unknown) => {
        const node = tasksTreeNodeFromArg(arg) as TasksTaskTreeNode | undefined;
        const file = node?.kind === 'task' ? node.file : undefined;
        if (!file) {
          void vscode.window.showWarningMessage('Select a task row in the Tasks tree.');
          return;
        }
        const picked = await vscode.window.showQuickPick(
          [
            { label: 'Hold', action: 'hold' as const },
            { label: 'Dropped', action: 'dropped' as const },
            { label: 'Clear override', action: 'clear' as const },
          ],
          { placeHolder: 'Task status override' },
        );
        if (!picked) {
          return;
        }
        await applyStatusOverrideToFile(file, picked.action);
        refresh();
      },
    ),
  );

  disposables.push(
    vscode.commands.registerCommand(
      'jmixNavigator.tasks.followUpFromTail',
      async (arg?: unknown) => {
        const node = tasksTreeNodeFromArg(arg) as TasksTailTreeNode | undefined;
        if (!node || node.kind !== 'tail') {
          void vscode.window.showWarningMessage('Select a tail item in the Tasks tree.');
          return;
        }
        const folder = workspaceFolder();
        if (!folder) {
          return;
        }
        const parentFile = node.file;
        const title = await vscode.window.showInputBox({
          prompt: 'Follow-up task title',
          value: `Follow-up: ${node.tailText.slice(0, 60)}`,
        });
        if (!title?.trim()) {
          return;
        }
        const branch = await vscode.window.showInputBox({
          prompt: 'Git branch for follow-up',
          value: node.parentTask?.branch ?? undefined,
        });
        if (!branch?.trim()) {
          return;
        }
        const slug = slugFromTitle(title);
        const workspaceRoot = getWorkspaceRootPath();
        if (!workspaceRoot) {
          return;
        }
        const resolved = resolveContainedTaskFilePath(
          workspaceRoot,
          scanService.readTasksDir(),
          `${slug}-task.md`,
        );
        if (!resolved.ok) {
          void vscode.window.showErrorMessage(`Jmix Navigator: ${resolved.error}`);
          return;
        }
        const newRel = resolved.relPath;
        const newUri = vscode.Uri.joinPath(folder.uri, ...newRel.split('/'));
        const parentUri = vscode.Uri.joinPath(folder.uri, ...parentFile.split('/'));
        const parentDoc = await vscode.workspace.openTextDocument(parentUri);
        const parentLine = parentDoc.lineAt(node.line - 1);
        const newContent = followUpTaskMarkdown(
          title.trim(),
          branch.trim(),
          parentFile,
          node.tailText,
        );

        const wsEdit = new vscode.WorkspaceEdit();
        wsEdit.createFile(newUri, { overwrite: false, ignoreIfExists: false });
        wsEdit.insert(newUri, new vscode.Position(0, 0), newContent);
        const annotated = annotateTailLineWithFollowUp(parentLine.text, newRel);
        wsEdit.replace(parentUri, parentLine.range, annotated);

        const ok = await vscode.workspace.applyEdit(wsEdit);
        if (!ok) {
          void vscode.window.showErrorMessage('Jmix Navigator: could not create follow-up task.');
          return;
        }
        refresh();
        const doc = await vscode.workspace.openTextDocument(newUri);
        await vscode.window.showTextDocument(doc, { preview: false });
      },
    ),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.tasks.generateCursorRule', async () => {
      const folder = workspaceFolder();
      if (!folder) {
        void vscode.window.showWarningMessage('Jmix Navigator: open a workspace folder.');
        return;
      }
      const tasksDir = scanService.readTasksDir().replace(/\\/g, '/');
      const rel = JMIX_TASKS_RULE_REL;
      const uri = vscode.Uri.joinPath(folder.uri, ...rel.split('/'));
      let existing: string | undefined;
      try {
        const buf = await vscode.workspace.fs.readFile(uri);
        existing = Buffer.from(buf).toString('utf8');
      } catch {
        existing = undefined;
      }
      const decision = decideRuleOverwrite(existing);
      if (decision.action === 'abort') {
        const msg =
          decision.reason === 'user_modified'
            ? `${rel} was edited manually. Open a preview or delete the file before regenerating.`
            : `Cannot overwrite ${rel}.`;
        void vscode.window.showWarningMessage(msg);
        return;
      }
      const next = buildJmixTasksRuleFile(tasksDir);
      const preview = await vscode.window.showInformationMessage(
        `Write ${rel}?`,
        { modal: true, detail: next.slice(0, 1200) },
        'Write',
        'Cancel',
      );
      if (preview !== 'Write') {
        return;
      }
      if (decision.action === 'write') {
        const dirUri = vscode.Uri.joinPath(folder.uri, '.cursor', 'rules');
        try {
          await vscode.workspace.fs.createDirectory(dirUri);
        } catch {
          /* may exist */
        }
        await vscode.workspace.fs.writeFile(uri, Buffer.from(next, 'utf8'));
        void vscode.window.showInformationMessage(`Wrote ${rel}`);
      }
    }),
  );

  const wsFolder = workspaceFolder();
  if (wsFolder) {
    const tasksDir = scanService.readTasksDir();
    const pattern = new vscode.RelativePattern(wsFolder, `${tasksDir}/**/*.md`);
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    disposables.push(
      watcher,
      watcher.onDidCreate(() => refresh()),
      watcher.onDidChange(() => refresh()),
      watcher.onDidDelete(() => refresh()),
    );
  }

  disposables.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(TASKS_DIR_CONFIG)) {
        refresh();
      }
    }),
  );

  refresh();

  return { scanService, treeProvider, treeView, disposables };
}