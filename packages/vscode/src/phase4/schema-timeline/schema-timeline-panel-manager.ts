import {
  assertValidGitRef,
  buildSchemaChronology,
  buildSemanticDiff,
  renderSemanticDiffMarkdown,
  type SchemaChronologyResult,
} from '@jmix-navigator/core';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { openAtLocation } from '../../commands/open-at-location.js';
import type { ScanService } from '../../scan/scan-service.js';
import {
  renderSchemaTimelineHtml,
  type SchemaTimelineActiveTab,
} from './render-schema-timeline-html.js';

const VIEW_TYPE = 'jmixNavigator.schemaTimeline';

const DEFAULT_BASE = 'HEAD~1';
const DEFAULT_HEAD = 'HEAD';

export class SchemaTimelinePanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private baseRef = DEFAULT_BASE;
  private headRef = DEFAULT_HEAD;
  private gitMarkdown: string | undefined;
  private gitError: string | undefined;
  private lastChronology: SchemaChronologyResult | undefined;
  private activeTab: SchemaTimelineActiveTab = 'schema';
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.disposables.push(
      scanService.onChange(() => {
        if (this.panel) {
          void this.reloadChronology();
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
        'Schema Timeline',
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
    await this.reloadChronology();
  }

  private async onMessage(msg: unknown): Promise<void> {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) {
      return;
    }
    const type = (msg as { type: unknown }).type;
    if (type === 'openLocation') {
      const file = (msg as { file?: unknown }).file;
      const line = (msg as { line?: unknown }).line;
      if (typeof file === 'string' && typeof line === 'number') {
        await openAtLocation({ file, line });
      }
      return;
    }
    if (type === 'compareGit') {
      const baseRef = (msg as { baseRef?: unknown }).baseRef;
      const headRef = (msg as { headRef?: unknown }).headRef;
      if (typeof baseRef === 'string' && typeof headRef === 'string') {
        await this.runGitCompare(baseRef.trim(), headRef.trim());
      }
      return;
    }
    if (type === 'copyGitMarkdown') {
      if (this.gitMarkdown) {
        await vscode.env.clipboard.writeText(this.gitMarkdown);
        void vscode.window.showInformationMessage('Copied semantic diff Markdown.');
      }
      return;
    }
    if (type === 'refresh') {
      await this.reloadChronology(true);
    }
  }

  private validateRef(ref: string): string | undefined {
    try {
      assertValidGitRef(ref);
      return undefined;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  private async runGitCompare(baseRef: string, headRef: string): Promise<void> {
    const baseErr = this.validateRef(baseRef);
    const headErr = this.validateRef(headRef);
    if (baseErr || headErr) {
      this.gitError = [baseErr, headErr].filter(Boolean).join('; ');
      this.activeTab = 'changes';
      this.paintHtml();
      return;
    }
    this.baseRef = baseRef;
    this.headRef = headRef;
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    if (!root || !snap.result) {
      this.gitError = 'Scan not ready.';
      this.activeTab = 'changes';
      this.paintHtml();
      return;
    }
    try {
      const diff = await buildSemanticDiff(root, {
        baseRef,
        headRef,
        currentModel: snap.result,
      });
      this.gitMarkdown = renderSemanticDiffMarkdown(diff);
      this.gitError = undefined;
    } catch (err) {
      this.gitError = err instanceof Error ? err.message : String(err);
      this.gitMarkdown = undefined;
    }
    this.activeTab = 'changes';
    this.paintHtml();
  }

  private async reloadChronology(_force = false): Promise<void> {
    const root = this.getWorkspaceRoot() ?? this.scanService.getSnapshot().workspaceRoot;
    const snap = this.scanService.getSnapshot();
    if (!this.panel) {
      return;
    }
    if (!root || !snap.result) {
      this.lastChronology = undefined;
      this.paintHtml('Scan not ready.');
      return;
    }
    this.lastChronology = await buildSchemaChronology(root, snap.result, {
      respectCursorIgnore: true,
    });
    this.paintHtml();
  }

  private paintHtml(notice?: string): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    this.panel.webview.html = renderSchemaTimelineHtml({
      nonce,
      chronology: this.lastChronology,
      gitMarkdown: this.gitMarkdown,
      gitError: this.gitError,
      baseRef: this.baseRef,
      headRef: this.headRef,
      notice,
      activeTab: this.activeTab,
    });
    if (this.lastChronology) {
      this.panel.title = `Schema Timeline (${this.lastChronology.tables.length} tables)`;
    }
  }
}