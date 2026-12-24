import {
  buildEntitySliceByModule,
  buildGroupedEntityGraph,
  renderEntityErMermaid,
  renderEntitySliceMermaid,
  type EntitySliceByModule,
} from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../../commands/open-at-location.js';
import type { ScanService } from '../../scan/scan-service.js';
import { oneHopErEntityIds } from './er-entity-ids.js';
import { handleEntitySliceMessage } from './entity-slice-messages.js';
import {
  renderEntitySliceErrorHtml,
  renderEntitySliceHtml,
} from './render-entity-slice-html.js';

const VIEW_TYPE = 'jmixNavigator.entitySlice';

export class EntitySlicePanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private entityName: string | undefined;
  private erMermaid = '';
  private sliceMermaid = '';
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.disposables.push(
      scanService.onChange(() => {
        if (this.panel && this.entityName) {
          void this.loadEntity(this.entityName, true);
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

  async reveal(entityName: string): Promise<void> {
    this.entityName = entityName;
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'Entity Slice',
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
    await this.loadEntity(entityName);
  }

  private async onMessage(msg: unknown): Promise<void> {
    await handleEntitySliceMessage(msg, {
      openAtLocation: async (file, line) => openAtLocation({ file, line }),
      copyErMermaid: async () => {
        if (this.erMermaid) {
          await vscode.env.clipboard.writeText(this.erMermaid);
          void vscode.window.showInformationMessage('Copied ER Mermaid.');
        }
      },
      copySliceMermaid: async () => {
        if (this.sliceMermaid) {
          await vscode.env.clipboard.writeText(this.sliceMermaid);
          void vscode.window.showInformationMessage('Copied slice Mermaid.');
        }
      },
      refresh: async () => {
        if (this.entityName) {
          await this.loadEntity(this.entityName, true);
        }
      },
    });
  }

  private async loadEntity(entityName: string, _force = false): Promise<void> {
    if (!this.panel) {
      return;
    }
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    const nonce = crypto.randomBytes(16).toString('base64');
    if (!root || !snap.result) {
      this.panel.webview.html = renderEntitySliceErrorHtml(nonce, 'Scan not ready.');
      return;
    }
    const built = buildEntitySliceByModule(snap.result, entityName, {
      workspaceRoot: root,
      respectCursorIgnore: true,
    });
    if (built.status === 'not_found') {
      this.panel.webview.html = renderEntitySliceErrorHtml(
        nonce,
        `Entity not found: ${entityName}`,
      );
      return;
    }
    if (built.status === 'ambiguous') {
      const pick = await vscode.window.showQuickPick(
        built.entityIds.map((id) => {
          const ent = snap.result!.entities.find((e) => e.id === id);
          return { label: ent?.fqn ?? id, entityId: id };
        }),
        { placeHolder: 'Ambiguous entity name — pick one' },
      );
      if (!pick) {
        return;
      }
      const ent = snap.result.entities.find((e) => e.id === pick.entityId);
      if (ent) {
        return this.loadEntity(ent.entityName || ent.fqn, true);
      }
      return;
    }
    const slice: EntitySliceByModule = built.slice;
    const grouped = buildGroupedEntityGraph(snap.result, {
      workspaceRoot: root,
      respectCursorIgnore: true,
      maxDepth: 2,
    });
    this.erMermaid = renderEntityErMermaid(snap.result, {
      entityIds: oneHopErEntityIds(slice, snap.result),
    });
    this.sliceMermaid = renderEntitySliceMermaid(slice);
    const ent = snap.result.entities.find((e) => e.id === slice.entityId);
    const label = ent?.fqn ?? entityName;
    this.panel.webview.html = renderEntitySliceHtml({
      nonce,
      entityLabel: label,
      slice,
      grouped,
      erMermaid: this.erMermaid,
      sliceMermaid: this.sliceMermaid,
    });
    this.panel.title = `Entity slice: ${ent?.entityName ?? entityName}`;
  }
}