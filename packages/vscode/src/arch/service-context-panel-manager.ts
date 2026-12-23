import type { ServiceContextResult } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { handleRoleHeatMatrixMessage } from '../roles/role-heat-matrix-messages.js';
import { renderServiceContextHtml } from './render-service-context-html.js';

export class ServiceContextPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly openAtLocation: (file: string, line: number) => Promise<void>,
  ) {}

  async reveal(ctx: ServiceContextResult): Promise<void> {
    const nonce = String(Date.now());
    const html = renderServiceContextHtml(ctx, nonce);
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        'jmixNavigator.serviceContext',
        'Jmix Service Context',
        vscode.ViewColumn.Beside,
        { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [this.extensionUri] },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
      this.panel.webview.onDidReceiveMessage(async (msg) => {
        await handleRoleHeatMatrixMessage(msg, {
          refresh: async () => undefined,
          openAtLocation: this.openAtLocation,
        });
      });
    }
    this.panel.title = ctx.bean.fqn;
    this.panel.webview.html = html;
    this.panel.reveal();
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = undefined;
  }
}