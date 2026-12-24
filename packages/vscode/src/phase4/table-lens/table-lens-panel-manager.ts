import { buildTableLensMetrics } from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../../commands/open-at-location.js';
import type { ScanService } from '../../scan/scan-service.js';
import { buildTableLensWebviewRows } from './build-table-lens-webview-rows.js';
import { renderTableLensHtml } from './render-table-lens-html.js';

const VIEW_TYPE = 'jmixNavigator.tableLens';

export class TableLensPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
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
    for (const d of this.disposables) {
      d.dispose();
    }
  }

  async reveal(): Promise<void> {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'TableLens',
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
      this.panel.webview.onDidReceiveMessage((msg) => {
        void this.onMessage(msg);
      });
    }
    this.panel.reveal(vscode.ViewColumn.Beside);
    await this.reload();
  }

  private async onMessage(msg: unknown): Promise<void> {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) {
      return;
    }
    const type = (msg as { type: unknown }).type;
    if (type === 'refresh') {
      await this.reload(true);
      return;
    }
    if (type === 'openLocation') {
      const file = (msg as { file?: unknown }).file;
      const line = (msg as { line?: unknown }).line;
      if (typeof file === 'string' && typeof line === 'number') {
        await openAtLocation({ file, line });
      }
    }
  }

  private async reload(_force = false): Promise<void> {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    if (!root || !snap.result) {
      this.panel.webview.html = renderTableLensHtml({ nonce, notice: 'Scan not ready.' });
      return;
    }
    const metrics = buildTableLensMetrics(root, snap.result, {
      includeWildcardRoles: false,
      respectCursorIgnore: true,
    });
    const rows = buildTableLensWebviewRows(metrics, snap.result, false);
    this.panel.webview.html = renderTableLensHtml({ nonce, metrics, rows });
    this.panel.title = `TableLens (${metrics.summary.totals.entities} entities)`;
  }
}