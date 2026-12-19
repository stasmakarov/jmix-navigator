import type { EntityFact, ProjectScanResult } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { openAtLocation, type OpenAtLocationArgs } from './commands/open-at-location.js';
import { editorLineFromOneBased } from './commands/open-at-location-utils.js';
import { EntityCardPanelManager } from './entity-card/entity-card-panel-manager.js';
import { formatEntityContextMarkdown } from './context/format-entity-context.js';
import { formatProjectPropertiesMarkdown } from './context/format-project-properties.js';
import { ProjectWatcher } from './scan/project-watcher.js';
import { ScanService } from './scan/scan-service.js';
import { JmixTreeDataProvider } from './tree/jmix-tree-provider.js';
import {
  TREE_MODE_CONFIG,
  TREE_MODE_CONTEXT,
  type TreeMode,
} from './tree/tree-mode.js';
import { McpAutoRegistration } from './mcp/mcp-auto-registration.js';
import { MessagesTablePanelManager } from './messages/messages-table-panel.js';
import { ConfigMatrixPanelManager } from './spring-config/config-matrix-panel-manager.js';
import { mergeSpringLaunchIntoLaunchJson } from './spring-config/launch-json-merge.js';
import {
  detectShellKind,
  formatBootRunCommandLine,
  resolveGradleWrapperCommand,
} from './spring-config/boot-run.js';
import {
  formatSpringStatusBarLabel,
  selectProfilesForNextRun,
} from './spring-config/profile-picker.js';
import {
  LAUNCH_MODULE_CONFIG,
  LAUNCH_PROFILES_CONFIG,
} from './spring-config/profile-launch-settings.js';
import { getWorkspaceRootPath } from './workspace/workspace-root.js';

const TREE_VIEW_ID = 'jmixNavigator.projectTree';

const scanService = new ScanService();
let treeProvider: JmixTreeDataProvider | undefined;
let statusBarItem: vscode.StatusBarItem | undefined;
let springStatusBarItem: vscode.StatusBarItem | undefined;
let configMatrixManager: ConfigMatrixPanelManager | undefined;
let messagesTableManager: MessagesTablePanelManager | undefined;
let projectWatcher: ProjectWatcher | undefined;
let entityCardManager: EntityCardPanelManager | undefined;
let disposables: vscode.Disposable[] = [];

function contextFormatOptions(): { workspaceRoot?: string } {
  const root = getWorkspaceRootPath();
  return root ? { workspaceRoot: root } : {};
}

function readTreeMode(): TreeMode {
  const raw = vscode.workspace.getConfiguration().get<string>(TREE_MODE_CONFIG);
  return raw === 'feature' ? 'feature' : 'type';
}

async function syncTreeModeContext(mode: TreeMode): Promise<void> {
  await vscode.commands.executeCommand('setContext', TREE_MODE_CONTEXT, mode);
}

function updateSpringStatusBar(): void {
  if (!springStatusBarItem) {
    return;
  }
  const profiles = vscode.workspace.getConfiguration().get<string[]>(LAUNCH_PROFILES_CONFIG) ?? [];
  const moduleId = vscode.workspace.getConfiguration().get<string>(LAUNCH_MODULE_CONFIG);
  springStatusBarItem.text = formatSpringStatusBarLabel(profiles);
  springStatusBarItem.tooltip =
    moduleId && profiles.length > 0
      ? `Next run: module ${moduleId}, profiles ${profiles.join(',')} (click to change)`
      : 'Select Spring profiles for next run (does not change running processes)';
}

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
  if (snap.state === 'updating') {
    statusBarItem.text = '$(sync~spin) Jmix: updating…';
    statusBarItem.tooltip = 'Applying file changes';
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

function attachWatcher(root: string): void {
  projectWatcher?.dispose();
  projectWatcher = new ProjectWatcher(scanService, root);
}

async function runRefresh(): Promise<void> {
  const root = getWorkspaceRootPath();
  if (!root) {
    void vscode.window.showWarningMessage(
      'Jmix Navigator: open a folder workspace to scan.',
    );
    return;
  }
  attachWatcher(root);
  await scanService.refresh(root);
}

async function toggleTreeMode(): Promise<void> {
  const next: TreeMode = readTreeMode() === 'type' ? 'feature' : 'type';
  const config = vscode.workspace.getConfiguration();
  await config.update(TREE_MODE_CONFIG, next, vscode.ConfigurationTarget.Global);
  await syncTreeModeContext(next);
  const snap = scanService.getSnapshot();
  treeProvider?.setTreeMode(next, snap);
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
  const md = formatEntityContextMarkdown(snap.result, entityId, contextFormatOptions());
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
  const md = formatEntityContextMarkdown(snap.result, entityId, contextFormatOptions());
  const doc = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: md,
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

async function openEntityCard(entityIdArg: unknown, treeItem?: unknown): Promise<void> {
  const entityId = await resolveEntityId(entityIdArg, treeItem);
  if (!entityId) {
    return;
  }
  const snap = scanService.getSnapshot();
  if (!snap.result) {
    void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
    return;
  }
  entityCardManager?.reveal(entityId);
}

export function activate(context: vscode.ExtensionContext): void {
  const initialMode = readTreeMode();
  void syncTreeModeContext(initialMode);

  treeProvider = new JmixTreeDataProvider(scanService, readTreeMode);
  entityCardManager = new EntityCardPanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );
  configMatrixManager = new ConfigMatrixPanelManager(context.extensionUri, scanService);
  messagesTableManager = new MessagesTablePanelManager(
    context.extensionUri,
    scanService,
    getWorkspaceRootPath,
  );
  const mcpRegistration = new McpAutoRegistration(context);
  disposables.push(
    treeProvider,
    scanService,
    entityCardManager,
    configMatrixManager,
    messagesTableManager,
    mcpRegistration,
  );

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

  springStatusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    99,
  );
  springStatusBarItem.command = 'jmixNavigator.selectProfilesForNextRun';
  updateSpringStatusBar();
  springStatusBarItem.show();
  disposables.push(springStatusBarItem);

  disposables.push(
    scanService.onChange((snap) => {
      updateStatusBar(snap);
    }),
  );

  disposables.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(TREE_MODE_CONFIG)) {
        return;
      }
      const mode = readTreeMode();
      void syncTreeModeContext(mode);
      treeProvider?.setTreeMode(mode, scanService.getSnapshot());
    }),
  );

  disposables.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(LAUNCH_PROFILES_CONFIG) || e.affectsConfiguration(LAUNCH_MODULE_CONFIG)) {
        updateSpringStatusBar();
      }
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.refresh', () => runRefresh()),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.toggleTreeMode', () => toggleTreeMode()),
    vscode.commands.registerCommand('jmixNavigator.toggleTreeModeToType', () => toggleTreeMode()),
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
    vscode.commands.registerCommand('jmixNavigator.openEntityCard', (treeItem?: unknown) =>
      openEntityCard(undefined, treeItem),
    ),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.selectProfilesForNextRun', async () => {
      const snap = scanService.getSnapshot();
      const sel = await selectProfilesForNextRun(snap.springConfigIndex);
      if (sel) {
        updateSpringStatusBar();
        void vscode.window.showInformationMessage(
          `Next run: ${sel.moduleName} with profiles [${sel.profiles.join(', ') || 'Boot defaults'}]`,
        );
      }
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.openConfigMatrix', async (arg?: unknown) => {
      const snap = scanService.getSnapshot();
      if (!snap.springConfigIndex || !snap.result) {
        void vscode.window.showWarningMessage('Jmix Navigator: Spring config not ready.');
        return;
      }
      let moduleId = vscode.workspace.getConfiguration().get<string>(LAUNCH_MODULE_CONFIG);
      if (arg && typeof arg === 'object' && 'moduleId' in arg) {
        const id = (arg as { moduleId: unknown }).moduleId;
        if (typeof id === 'string') {
          moduleId = id;
        }
      }
      if (!moduleId) {
        const mods = snap.springConfigIndex.modules.filter((m) => m.documents.length > 0);
        if (mods.length === 1) {
          moduleId = mods[0]!.moduleId;
        } else {
          const pick = await vscode.window.showQuickPick(
            mods.map((m) => ({ label: m.moduleName, moduleId: m.moduleId })),
            { placeHolder: 'Module for config matrix' },
          );
          moduleId = pick?.moduleId;
        }
      }
      if (!moduleId) {
        return;
      }
      await configMatrixManager?.reveal({
        moduleId,
        springIndex: snap.springConfigIndex,
      });
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.runBootRunWithProfiles', async () => {
      const snap = scanService.getSnapshot();
      if (!snap.result?.jmix.isJmixProject) {
        void vscode.window.showWarningMessage('Jmix Navigator: not a Jmix project.');
        return;
      }
      const config = vscode.workspace.getConfiguration();
      const moduleId = config.get<string>(LAUNCH_MODULE_CONFIG);
      const profiles = config.get<string[]>(LAUNCH_PROFILES_CONFIG) ?? [];
      if (!moduleId) {
        void vscode.window.showWarningMessage(
          'Select profiles for next run first (status bar or command palette).',
        );
        return;
      }
      const mod = snap.result.modules.find((m) => m.id === moduleId);
      if (!mod) {
        void vscode.window.showWarningMessage(`Unknown module id ${moduleId}`);
        return;
      }
      let preview: string;
      try {
        preview = formatBootRunCommandLine({
          gradleWrapper: resolveGradleWrapperCommand(mod.buildRoot),
          projectPath: mod.projectPath,
          activeProfiles: profiles,
          shell: detectShellKind(process.platform, vscode.env.shell),
        });
      } catch (err) {
        void vscode.window.showErrorMessage(
          `Jmix Navigator: cannot build bootRun command: ${err instanceof Error ? err.message : String(err)}`,
        );
        return;
      }
      const confirm = await vscode.window.showWarningMessage(
        `Run bootRun with selected profiles?
${preview}`,
        { modal: true },
        'Run in terminal',
      );
      if (confirm !== 'Run in terminal') {
        return;
      }
      const term = vscode.window.createTerminal({
        name: `Jmix bootRun ${mod.name}`,
        cwd: snap.workspaceRoot || undefined,
      });
      term.show();
      term.sendText(preview);
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.openMessagesTable', (treeItem?: unknown) => {
      const bundleId =
        treeItem && typeof treeItem === 'object' && 'logicalBundleId' in treeItem
          ? (treeItem as { logicalBundleId?: unknown }).logicalBundleId
          : undefined;
      return messagesTableManager?.reveal(typeof bundleId === 'string' ? bundleId : undefined);
    }),
  );

  disposables.push(
    vscode.commands.registerCommand('jmixNavigator.addSpringLaunchConfiguration', async () => {
      const snap = scanService.getSnapshot();
      const config = vscode.workspace.getConfiguration();
      const moduleId = config.get<string>(LAUNCH_MODULE_CONFIG);
      const profiles = config.get<string[]>(LAUNCH_PROFILES_CONFIG) ?? [];
      const mod = snap.result?.modules.find((m) => m.id === moduleId);
      const folder = vscode.workspace.workspaceFolders?.[0];
      if (!folder) {
        return;
      }
      const launchUri = vscode.Uri.joinPath(folder.uri, '.vscode/launch.json');
      let raw: string | undefined;
      try {
        const doc = await vscode.workspace.fs.readFile(launchUri);
        raw = Buffer.from(doc).toString('utf8');
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
        if (code !== 'FileNotFound' && code !== 'ENOENT') {
          void vscode.window.showErrorMessage(
            `Jmix Navigator: could not read .vscode/launch.json (${code || String(err)}); nothing was written.`,
          );
          return;
        }
        raw = undefined;
      }
      const merged = mergeSpringLaunchIntoLaunchJson(raw, {
        name: '',
        profiles,
        cwd: mod ? '${workspaceFolder}' : undefined,
        projectName: mod?.name,
      });
      if (!merged.ok) {
        void vscode.window.showErrorMessage(`launch.json: ${merged.error}`);
        return;
      }
      if (!merged.changed) {
        void vscode.window.showInformationMessage(`launch.json already contains ${merged.entryName}`);
        return;
      }
      const preview = await vscode.window.showInformationMessage(
        `Add or update launch configuration "${merged.entryName}"?`,
        { modal: true },
        'Write launch.json',
      );
      if (preview !== 'Write launch.json') {
        return;
      }
      await vscode.workspace.fs.writeFile(launchUri, Buffer.from(merged.content, 'utf8'));
      void vscode.window.showInformationMessage(`Updated ${launchUri.fsPath}`);
    }),
  );

  void runRefresh();

  for (const d of disposables) {
    context.subscriptions.push(d);
  }
}

export function deactivate(): void {
  projectWatcher?.dispose();
  projectWatcher = undefined;
  for (const d of disposables) {
    d.dispose();
  }
  disposables = [];
  treeProvider = undefined;
  entityCardManager = undefined;
  statusBarItem = undefined;
  springStatusBarItem = undefined;
  configMatrixManager = undefined;
  messagesTableManager = undefined;
}

/** Re-export for unit tests of line clamping without loading the extension host. */
export { editorLineFromOneBased };