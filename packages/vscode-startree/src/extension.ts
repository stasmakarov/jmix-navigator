import type { JmixNavigatorApi } from 'jmix-navigator/api';
import * as vscode from 'vscode';

import { FocusViewPanelManager } from './focus-view-panel-manager.js';
import { resolveJmixNavigatorApi } from './navigator-api.js';

let panelManager: FocusViewPanelManager | undefined;
let refreshSub: vscode.Disposable | undefined;
let apiRef: JmixNavigatorApi | undefined;
let contextRef: vscode.ExtensionContext | undefined;

export function activate(context: vscode.ExtensionContext): void {
  contextRef = context;
  const getApi = () => resolveJmixNavigatorApi();

  panelManager = new FocusViewPanelManager(context.extensionUri, getApi);

  context.subscriptions.push(
    vscode.commands.registerCommand('jmixNavigatorStartree.openFocusView', () =>
      openFocusView(getApi),
    ),
    vscode.commands.registerCommand('jmixNavigatorStartree.focusNode', (centerId?: string) =>
      focusNode(getApi, centerId),
    ),
    {
      dispose: () => {
        refreshSub?.dispose();
        panelManager?.dispose();
        panelManager = undefined;
        apiRef = undefined;
      },
    },
  );

  void ensureRefreshSubscription(getApi);
}

async function ensureRefreshSubscription(
  getApi: () => Promise<JmixNavigatorApi | undefined>,
): Promise<void> {
  const api = await getApi();
  if (!api || api === apiRef) {
    return;
  }
  refreshSub?.dispose();
  apiRef = api;
  if (panelManager) {
    refreshSub = panelManager.subscribeToModelRefresh(api);
    contextRef?.subscriptions.push(refreshSub);
  }
}

async function openFocusView(getApi: () => Promise<JmixNavigatorApi | undefined>): Promise<void> {
  const api = await getApi();
  if (!api || !panelManager) {
    return;
  }
  await ensureRefreshSubscription(getApi);
  const candidates = await api.listFocusCandidates();
  if (candidates.length === 0) {
    void vscode.window.showWarningMessage(
      'No focus candidates yet. Open a Jmix workspace and wait for Jmix Navigator scan.',
    );
    return;
  }
  const picked = await vscode.window.showQuickPick(
    candidates.map((c) => ({
      label: c.label,
      description: c.kind,
      detail: c.id,
      id: c.id,
    })),
    { placeHolder: 'Select focus target for StarTree' },
  );
  if (!picked) {
    return;
  }
  await panelManager.reveal(picked.id);
}

async function focusNode(
  getApi: () => Promise<JmixNavigatorApi | undefined>,
  centerId?: string,
): Promise<void> {
  const api = await getApi();
  if (!api || !panelManager) {
    return;
  }
  await ensureRefreshSubscription(getApi);
  let id = centerId;
  if (!id) {
    const candidates = await api.listFocusCandidates();
    if (candidates.length === 0) {
      void vscode.window.showWarningMessage('No focus candidates available.');
      return;
    }
    const picked = await vscode.window.showQuickPick(
      candidates.map((c) => ({
        label: c.label,
        description: c.kind,
        detail: c.id,
        id: c.id,
      })),
      { placeHolder: 'Focus object in StarTree' },
    );
    if (!picked) {
      return;
    }
    id = picked.id;
  }
  await panelManager.reveal(id);
}

export function deactivate(): void {
  refreshSub?.dispose();
  panelManager?.dispose();
  panelManager = undefined;
}