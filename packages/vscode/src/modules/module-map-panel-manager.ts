import type { ModuleMapResult } from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';
import type { ScanService } from '../scan/scan-service.js';
import {
  analyzeModuleMapForWorkspace,
  deliverMermaidExport,
  mermaidFromModuleMap,
} from './module-map-export.js';
import { handleModuleMapMessage } from './module-map-messages.js';
import { renderModuleMapHtml } from './render-module-map-html.js';

const VIEW_TYPE = 'jmixNavigator.moduleMap';

export class ModuleMapPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private lastMap: ModuleMapResult | undefined;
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

  getLastMap(): ModuleMapResult | undefined {
    return this.lastMap;
  }

  async reveal(): Promise<void> {
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'Module Map',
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
    await handleModuleMapMessage(msg, {
      refresh: () => this.reload(true),
      copyMermaid: async (collapseStarters) => {
        await this.ensureMap();
        if (!this.lastMap) {
          void vscode.window.showWarningMessage('Jmix: Module Map not ready.');
          return;
        }
        const text = mermaidFromModuleMap(this.lastMap, { collapseStarters });
        await deliverMermaidExport(text, 'copy');
      },
      openMermaidDocument: async (collapseStarters) => {
        await this.ensureMap();
        if (!this.lastMap) {
          void vscode.window.showWarningMessage('Jmix: Module Map not ready.');
          return;
        }
        const text = mermaidFromModuleMap(this.lastMap, { collapseStarters });
        await deliverMermaidExport(text, 'document');
      },
      openAtLocation: async (file, line) => {
        await openAtLocation({ file, line });
      },
    });
  }

  private async ensureMap(): Promise<void> {
    if (this.lastMap) {
      return;
    }
    await this.reload();
  }

  private async reload(force = false): Promise<void> {
    if (!this.panel || (this.loading && !force)) {
      return;
    }
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    if (!root) {
      this.renderHtml(undefined, 'Open a workspace folder to analyze modules.');
      return;
    }
    this.loading = true;
    try {
      this.lastMap = await analyzeModuleMapForWorkspace(root);
      this.renderHtml(this.lastMap);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastMap = undefined;
      this.renderHtml(undefined, `Module map failed: ${message}`);
      void vscode.window.showErrorMessage(`Jmix: module map analysis failed: ${message}`);
    } finally {
      this.loading = false;
    }
  }

  private renderHtml(map: ModuleMapResult | undefined, notice?: string): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    this.panel.webview.html = renderModuleMapHtml(map, { nonce, notice });
    if (map) {
      this.panel.title = `Module Map (${map.modules.length} modules)`;
    } else {
      this.panel.title = 'Module Map';
    }
  }
}