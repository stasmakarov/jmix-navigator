import {
  buildUiNavigationMap,
  renderUiNavigationMermaid,
  type UiNavigationMap,
} from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../../commands/open-at-location.js';
import type { ScanService } from '../../scan/scan-service.js';
import { handleUiNavigationMessage } from './ui-navigation-messages.js';
import { renderUiNavigationHtml } from './render-ui-navigation-html.js';

const VIEW_TYPE = 'jmixNavigator.uiNavigationMap';

export class UiNavigationPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private lastMap: UiNavigationMap | undefined;
  private lastMermaid = '';
  private focusViewId: string | undefined;
  private loading = false;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.disposables.push(
      scanService.onChange(() => {
        if (this.panel) {
          void this.reload();
        }
      }),
    );
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
    for (const d of this.disposables) {
      d.dispose();
    }
  }

  async reveal(viewId?: string): Promise<void> {
    if (viewId) {
      this.focusViewId = viewId;
    }
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'UI Navigation Map',
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [this.extensionUri],
        },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
      this.panel.webview.onDidReceiveMessage((msg: unknown) => {
        void this.onMessage(msg);
      });
    }
    this.panel.reveal(vscode.ViewColumn.Beside);
    await this.reload();
  }

  private async onMessage(msg: unknown): Promise<void> {
    await handleUiNavigationMessage(msg, {
      refresh: () => this.reload(true),
      copyMermaid: async () => {
        if (!this.lastMermaid) {
          return;
        }
        await vscode.env.clipboard.writeText(this.lastMermaid);
        void vscode.window.showInformationMessage('Copied UI navigation Mermaid to clipboard.');
      },
      openAtLocation: async (file, line) => {
        await openAtLocation({ file, line });
      },
    });
  }

  private async reload(force = false): Promise<void> {
    if (!this.panel || (this.loading && !force)) {
      return;
    }
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    if (!root || !snap.result) {
      this.renderHtml(undefined, 'Scan not ready.');
      return;
    }
    this.loading = true;
    try {
      this.lastMap = buildUiNavigationMap(root, snap.result, { respectCursorIgnore: true });
      this.lastMermaid = renderUiNavigationMermaid(this.lastMap, { hideUnreachable: false });
      this.renderHtml(this.lastMap);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastMap = undefined;
      this.lastMermaid = '';
      this.renderHtml(undefined, message);
    } finally {
      this.loading = false;
    }
  }

  private renderHtml(map: UiNavigationMap | undefined, notice?: string): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    this.panel.webview.html = renderUiNavigationHtml(map, {
      nonce,
      notice,
      focusViewId: this.focusViewId,
      mermaidSource: this.lastMermaid,
    });
    if (map) {
      this.panel.title = `UI Navigation (${map.edges.length} edges)`;
    }
  }
}