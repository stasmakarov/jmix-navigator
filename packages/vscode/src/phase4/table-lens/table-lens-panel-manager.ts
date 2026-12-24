import { buildTableLensMetrics, type TableLensSummary } from '@jmix-navigator/core';
import type { TableLensDataset, TableLensThemeName } from '@digitilius/tablelens';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../../commands/open-at-location.js';
import type { ScanService } from '../../scan/scan-service.js';
import { buildTableLensDataset } from './build-table-lens-dataset.js';
import { buildTableLensWebviewRows } from './build-table-lens-webview-rows.js';
import { renderTableLensHtml } from './render-table-lens-html.js';
import { vscodeThemeToTableLens } from './theme.js';
import type { TableLensExtensionToWebviewMessage } from './webview/messages.js';
import { parseTableLensWebviewMessage } from './webview/messages.js';

const VIEW_TYPE = 'jmixNavigator.tableLens';

export class TableLensPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private shellLoaded = false;
  private webviewReady = false;
  private pendingData: Extract<TableLensExtensionToWebviewMessage, { type: 'setData' }> | undefined;
  private readonly disposables: vscode.Disposable[] = [];
  private panelDisposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.disposables.push(
      scanService.onChange(() => {
        if (this.panel) {
          void this.pushData();
        }
      }),
    );
  }

  dispose(): void {
    this.panel?.dispose();
    this.clearPanelDisposables();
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
        this.shellLoaded = false;
        this.webviewReady = false;
        this.pendingData = undefined;
        this.clearPanelDisposables();
      });
      this.panel.webview.onDidReceiveMessage((msg) => {
        void this.onMessage(msg);
      });
      this.shellLoaded = false;
      this.webviewReady = false;
    }
    this.panel.reveal(vscode.ViewColumn.Beside);
    await this.pushData();
  }

  private clearPanelDisposables(): void {
    for (const d of this.panelDisposables) {
      d.dispose();
    }
    this.panelDisposables = [];
  }

  private ensureThemeSubscription(): void {
    if (this.panelDisposables.length > 0) {
      return;
    }
    this.panelDisposables.push(
      vscode.window.onDidChangeActiveColorTheme(() => {
        void this.postTheme();
      }),
    );
  }

  private async onMessage(msg: unknown): Promise<void> {
    const parsed = parseTableLensWebviewMessage(msg);
    if (!parsed) {
      return;
    }
    switch (parsed.type) {
      case 'ready':
        this.webviewReady = true;
        if (this.pendingData) {
          const pending = this.pendingData;
          this.pendingData = undefined;
          await this.panel?.webview.postMessage(pending);
        } else {
          await this.pushData();
        }
        break;
      case 'refresh': {
        const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
        if (root) {
          await this.scanService.refresh(root);
        }
        await this.pushData();
        break;
      }
      case 'openLocation':
        await openAtLocation({ file: parsed.file, line: parsed.line });
        break;
      default:
        break;
    }
  }

  private setShellHtml(): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    const webview = this.panel.webview;
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'tablelens.js'),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'tablelens.css'),
    );
    this.panel.webview.html = renderTableLensHtml({
      nonce,
      cspSource: webview.cspSource,
      scriptUri: scriptUri.toString(),
      styleUri: styleUri.toString(),
    });
    this.shellLoaded = true;
    this.webviewReady = false;
    this.ensureThemeSubscription();
  }

  private setNoticeHtml(notice: string): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    this.panel.webview.html = renderTableLensHtml({
      nonce,
      cspSource: this.panel.webview.cspSource,
      notice,
    });
    this.shellLoaded = false;
    this.webviewReady = false;
    this.pendingData = undefined;
    this.clearPanelDisposables();
  }

  private currentTheme(): TableLensThemeName {
    return vscodeThemeToTableLens(vscode.window.activeColorTheme.kind);
  }

  private async postTheme(): Promise<void> {
    if (!this.panel || !this.webviewReady) {
      return;
    }
    await this.panel.webview.postMessage({ type: 'setTheme', theme: this.currentTheme() });
  }

  private async postSetData(
    msg: Extract<TableLensExtensionToWebviewMessage, { type: 'setData' }>,
  ): Promise<void> {
    if (!this.panel) {
      return;
    }
    if (!this.webviewReady) {
      this.pendingData = msg;
      return;
    }
    await this.panel.webview.postMessage(msg);
  }

  private async pushData(): Promise<void> {
    if (!this.panel) {
      return;
    }
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    if (!root || !snap.result) {
      this.setNoticeHtml('Scan not ready.');
      return;
    }

    const metrics = buildTableLensMetrics(root, snap.result, {
      includeWildcardRoles: false,
      respectCursorIgnore: true,
    });
    const rows = buildTableLensWebviewRows(metrics, snap.result, false);
    const dataset: TableLensDataset = buildTableLensDataset(metrics, rows);
    const summary: TableLensSummary = metrics.summary;

    if (!this.shellLoaded) {
      this.setShellHtml();
    }

    this.panel.title = `TableLens (${summary.totals.entities} entities)`;
    const msg: TableLensExtensionToWebviewMessage = {
      type: 'setData',
      dataset,
      summary,
      theme: this.currentTheme(),
    };
    await this.postSetData(msg);
  }
}