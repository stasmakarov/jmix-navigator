import { buildRoleHeatMatrix, type RoleHeatMatrix } from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';
import type { ScanService } from '../scan/scan-service.js';
import { handleRoleHeatMatrixMessage } from './role-heat-matrix-messages.js';
import { renderRoleHeatMatrixHtml } from './render-role-heat-matrix-html.js';

const VIEW_TYPE = 'jmixNavigator.roleHeatMatrix';

export class RoleHeatMatrixPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private lastMatrix: RoleHeatMatrix | undefined;
  private loading = false;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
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

  async reveal(): Promise<void> {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'Role Heat Matrix',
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
    await handleRoleHeatMatrixMessage(msg, {
      refresh: () => this.reload(true),
      openAtLocation: async (file, line) => {
        await openAtLocation({ file, line });
      },
    });
  }

  private async reload(force = false): Promise<void> {
    if (!this.panel || (this.loading && !force)) {
      return;
    }
    const snap = this.scanService.getSnapshot();
    const result = snap.result;
    if (!result) {
      this.lastMatrix = undefined;
      this.renderHtml(undefined, 'Run a scan or open a Jmix workspace.');
      return;
    }
    this.loading = true;
    try {
      const root = snap.workspaceRoot ?? result.workspaceRoot;
      this.lastMatrix = buildRoleHeatMatrix(result, {
        workspaceRoot: root,
        respectCursorIgnore: true,
      });
      this.renderHtml(this.lastMatrix);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastMatrix = undefined;
      this.renderHtml(undefined, `Role heat matrix failed: ${message}`);
      void vscode.window.showErrorMessage(`Jmix: role heat matrix failed: ${message}`);
    } finally {
      this.loading = false;
    }
  }

  private renderHtml(matrix: RoleHeatMatrix | undefined, notice?: string): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    this.panel.webview.html = renderRoleHeatMatrixHtml(matrix, { nonce, notice });
    if (matrix) {
      this.panel.title = `Role Heat Matrix (${matrix.roles.length} roles)`;
    } else {
      this.panel.title = 'Role Heat Matrix';
    }
  }
}