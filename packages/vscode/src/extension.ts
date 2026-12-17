import type { EntityFact, ProjectScanResult } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { openAtLocation, type OpenAtLocationArgs } from './commands/open-at-location.js';
import { editorLineFromOneBased } from './commands/open-at-location-utils.js';
import { formatEntityContextMarkdown } from './context/format-entity-context.js';
import { formatProjectPropertiesMarkdown } from './context/format-project-properties.js';
import { shouldRescanOnSave } from './scan/rescan-extensions.js';
import { ScanService } from './scan/scan-service.js';
import { JmixTreeDataProvider } from './tree/jmix-tree-provider.js';
import { getWorkspaceRootPath } from './workspace/workspace-root.js';

const DEBOUNCE_MS = 300;
const TREE_VIEW_ID = 'jmixNavigator.projectTree';

const scanService = new ScanService();
let treeProvider: JmixTreeDataProvider | undefined;
let statusBarItem: vscode.StatusBarItem | undefined;
let saveDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let disposables: vscode.Disposable[] = [];

function updateStatusBar(snap: ReturnType<ScanService['getSnapshot']>): void {
  if (!statusBarItem) {
    return;
  }
  if (!snap.workspaceRoot) {
    statusBarItem.text = '$(list-tree) Jmix';
    statusBarItem.tooltip = 'Open a workspace folder to scan';
    return;
  }
  if (snap.state === 'scanning') {
    statusBarItem.text = '$(sync~spin) Jmix: scanning…';
    statusBarItem.tooltip = 'Scanning project';
    return;
  }
  if (snap.state === 'error') {
    statusBarItem.text = '$(error) Jmix: scan failed';
    statusBarItem.tooltip = snap.error ?? 'Scan failed';
    return;
  }
  const r = snap.result;
  if (!r?.jmix.isJmixProject) {
    statusBarItem.text = '$(list-tree) Jmix: not detected';
    statusBarItem.tooltip = 'No Jmix Gradle plugin detected';
    return;
  }
  const nEnt = r.entities.length;
  const nView = r.views.length;
  const nEnum = r.enums.length;
  statusBarItem.text = `$(list-tree) Jmix: ${nEnt} entities, ${nView} views, ${nEnum} enums`;
  statusBarItem.tooltip = 'Click to refresh';
}

async function runRefresh(): Promise<void> {
  const root = getWorkspaceRootPath();
  if (!root) {
    void vscode.window.showWarningMessage(
      'Jmix Navigator: open a folder workspace to scan.',
    );
    return;
  }
  await scanService.refresh(root);
}

async function pickEntity(result: ProjectScanResult): Promise<EntityFact | undefined> {
  const items = [...result.entities].sort((a, b) => a.fqn.localeCompare(b.fqn));
  if (items.length === 0) {
    void vscode.window.showInformationMessage('Jmix Navigator: no entities in scan.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(
    items.map((e) => ({
      label: e.fqn,
      description: e.entityName,
      entity: e,
    })),
    { placeHolder: 'Select entity' },
  );
  return picked?.entity;
}

function entityIdFromArg(arg: unknown): string | undefined {
  if (typeof arg === 'string') {
    return arg;
  }
  if (arg && typeof arg === 'object' && 'entityId' in arg) {
    const id = (arg as { entityId: unknown }).entityId;
    return typeof id === 'string' ? id : undefined;
  }
  return undefined;
}

async function resolveEntityId(
  entityIdArg: unknown,
  treeItem?: unknown,
): Promise<string | undefined> {
  const direct = entityIdFromArg(entityIdArg);
  if (direct) {
    return direct;
  }
  if (treeItem && typeof treeItem === 'object' && treeItem !== null && 'entityId' in treeItem) {
    const id = (treeItem as { entityId: unknown }).entityId;
    if (typeof id === 'string') {
      return id;
    }
  }
  const snap = scanService.getSnapshot();
  if (!snap.result) {
    void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
    return undefined;
  }
  const entity = await pickEntity(snap.result);
  return entity?.id;
}

async function copyEntityContext(entityIdArg: unknown, treeItem?: unknown): Promise<void> {
  const entityId = await resolveEntityId(entityIdArg, treeItem);
  if (!entityId) {
    return;
  }
  const snap = scanService.getSnapshot();
  if (!snap.result) {
    return;
  }
  const md = formatEntityContextMarkdown(snap.result, entityId);
  await vscode.env.clipboard.writeText(md);
  const ent = snap.result.entities.find((e) => e.id === entityId);
  void vscode.window.showInformationMessage(
    `Copied entity context for ${ent?.fqn ?? entityId}`,
  );
}

async function showProjectProperties(): Promise<void> {
  const snap = scanService.getSnapshot();
  if (!snap.result) {
    void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
    return;
  }
  const md = formatProjectPropertiesMarkdown(snap.result);
  const doc = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: md,
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

async function previewEntityContext(entityIdArg: unknown, treeItem?: unknown): Promise<void> {
  const entityId = await resolveEntityId(entityIdArg, treeItem);
  if (!entityId) {
    return;
  }
  const snap = scanService.getSnapshot();
  if (!snap.result) {
    return;
  }
  const md = formatEntityContextMarkdown(snap.result, entityId);
  const doc = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: md,
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

export function activate(context: vscode.ExtensionContext): void {
  treeProvider = new JmixTreeDataProvider(scanService);
  disposables.push(treeProvider, scanService);

  disposables.push(
    vscode.window.registerTreeDataProvider(TREE_VIEW_ID, treeProvider),
  );

  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100,
  );
  statusBarItem.command = 'jmixNavigator.refresh';
  statusBarItem.show();
  disposables.push(statusBarItem);

  disposables.push(
    scanService.onChange((snap) => {
      updateStatusBar(snap);
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.refresh', () => runRefresh()),
  );

  disposables.push(
    vscode.commands.registerCommand(
      'jmixNavigator.openAtLocation',
      (args: OpenAtLocationArgs) => openAtLocation(args),
    ),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.copyEntityContext', (treeItem?: unknown) =>
      copyEntityContext(undefined, treeItem),
    ),
  );

  disposables.push(
    vscode.commands.registerCommand(
      'jmixNavigator.previewEntityContext',
      (treeItem?: unknown) => previewEntityContext(undefined, treeItem),
    ),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.showProjectProperties', () =>
      showProjectProperties(),
    ),
  );

  disposables.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (!shouldRescanOnSave(doc.uri.fsPath)) {
        return;
      }
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer);
      }
      saveDebounceTimer = setTimeout(() => {
        saveDebounceTimer = undefined;
        void runRefresh();
      }, DEBOUNCE_MS);
    }),
  );

  void runRefresh();

  for (const d of disposables) {
    context.subscriptions.push(d);
  }
}

export function deactivate(): void {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = undefined;
  }
  for (const d of disposables) {
    d.dispose();
  }
  disposables = [];
  treeProvider = undefined;
  statusBarItem = undefined;
}

/** Re-export for unit tests of line clamping without loading the extension host. */
export { editorLineFromOneBased };