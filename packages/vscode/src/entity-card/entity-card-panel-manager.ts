import type { ProjectScanResult } from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';
import { formatEntityContextMarkdown } from '../context/format-entity-context.js';
import type { ScanService } from '../scan/scan-service.js';
import { buildEntityCardModel } from './build-entity-card-model.js';
import { renderEntityCardHtml } from './render-entity-card-html.js';

const VIEW_TYPE = 'jmixNavigator.entityCard';

interface EntityCardPanel {
  entityId: string;
  panel: vscode.WebviewPanel;
}

export class EntityCardPanelManager implements vscode.Disposable {
  private readonly panels = new Map<string, EntityCardPanel>();
  private readonly disposables: vscode.Disposable[] = [];
  private lastResult: ProjectScanResult | undefined;
  private workspaceRoot = '';

  constructor(
    private readonly extensionUri: vscode.Uri,
    scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
    private readonly onEntityNavigated?: (entityId: string) => void,
  ) {
    this.disposables.push(
      scanService.onChange((snap) => {
        this.workspaceRoot = snap.workspaceRoot;
        this.lastResult = snap.result;
        this.refreshAllPanels();
      }),
    );
  }

  reveal(entityId: string): void {
    const existing = this.panels.get(entityId);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Beside);
      this.updatePanel(entityId, existing.panel);
      return;
    }

    const model = this.lastResult ? buildEntityCardModel(this.lastResult, entityId) : undefined;
    const title = model?.header.displayName ?? entityId;

    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, title, vscode.ViewColumn.Beside, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [this.extensionUri],
    });

    const entry: EntityCardPanel = { entityId, panel };
    this.panels.set(entityId, entry);

    panel.onDidDispose(() => {
      this.panels.delete(entityId);
    });

    panel.webview.onDidReceiveMessage((msg: unknown) => {
      this.handleMessage(entityId, msg);
    });

    this.updatePanel(entityId, panel);
  }

  private handleMessage(entityId: string, msg: unknown): void {
    if (!msg || typeof msg !== 'object') {
      return;
    }
    const type = (msg as { type?: unknown }).type;
    if (type === 'openLocation') {
      const file = (msg as { file?: unknown }).file;
      const line = (msg as { line?: unknown }).line;
      if (typeof file === 'string' && typeof line === 'number') {
        void openAtLocation({ file, line });
      }
      return;
    }
    if (type === 'openEntity') {
      const targetEntityId = (msg as { entityId?: unknown }).entityId;
      if (typeof targetEntityId === 'string') {
        this.reveal(targetEntityId);
        this.onEntityNavigated?.(targetEntityId);
      }
      return;
    }
    if (type === 'previewContext' || type === 'copyContext') {
      const snap = this.lastResult;
      const root = this.getWorkspaceRoot() ?? this.workspaceRoot;
      if (!snap) {
        void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
        return;
      }
      const md = formatEntityContextMarkdown(snap, entityId, { workspaceRoot: root || undefined });
      if (type === 'copyContext') {
        void vscode.env.clipboard.writeText(md).then(() => {
          const ent = snap.entities.find((e) => e.id === entityId);
          void vscode.window.showInformationMessage(
            `Copied entity context for ${ent?.fqn ?? entityId}`,
          );
        });
      } else {
        void vscode.workspace
          .openTextDocument({ language: 'markdown', content: md })
          .then((doc) => vscode.window.showTextDocument(doc, { preview: true }));
      }
    }
  }

  private refreshAllPanels(): void {
    for (const [entityId, { panel }] of this.panels) {
      this.updatePanel(entityId, panel);
    }
  }

  private updatePanel(entityId: string, panel: vscode.WebviewPanel): void {
    const result = this.lastResult;
    const model = result ? buildEntityCardModel(result, entityId) : undefined;
    const removed = !model;
    if (model) {
      panel.title = model.header.displayName;
    } else {
      panel.title = 'Entity removed';
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    panel.webview.html = renderEntityCardHtml(model, {
      nonce,
      entityId,
      removed,
    });
  }

  dispose(): void {
    for (const { panel } of this.panels.values()) {
      panel.dispose();
    }
    this.panels.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}