import type { ProjectScanResult, SpringConfigIndex } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';
import type { ScanService } from '../scan/scan-service.js';
import { buildConfigMatrixModel } from './build-config-matrix-model.js';
import {
  LAUNCH_MODULE_CONFIG,
  LAUNCH_PROFILES_CONFIG,
  readMaskingFromConfiguration,
} from './profile-launch-settings.js';
import { renderConfigMatrixHtml } from './render-config-matrix-html.js';

const VIEW_TYPE = 'jmixNavigator.configMatrix';

interface PanelState {
  moduleId: string;
  profileColumns: string[];
  effectiveProfiles: string[];
  keyPrefix: string;
  revealSecrets: boolean;
}

export class ConfigMatrixPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private state: PanelState | undefined;
  private disposables: vscode.Disposable[] = [];

  constructor(
    _extensionUri: vscode.Uri,
    private readonly scanService: ScanService,
  ) {
    this.disposables.push(
      scanService.onChange(() => {
        if (this.panel && this.state) {
          void this.refreshHtml();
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

  async reveal(params: {
    moduleId: string;
    springIndex?: SpringConfigIndex;
    profileColumns?: string[];
    effectiveProfiles?: string[];
  }): Promise<void> {
    const mod = params.springIndex?.modules.find((m) => m.moduleId === params.moduleId);
    const profileColumns =
      params.profileColumns ??
      (mod?.profiles.map((p) => p.name).filter((n, i, a) => a.indexOf(n) === i).sort() ?? []);

    const config = vscode.workspace.getConfiguration();
    const storedModule = config.get<string>(LAUNCH_MODULE_CONFIG);
    const storedProfiles = config.get<string[]>(LAUNCH_PROFILES_CONFIG) ?? [];
    const effectiveProfiles =
      params.effectiveProfiles ??
      (storedModule === params.moduleId ? storedProfiles : []);

    this.state = {
      moduleId: params.moduleId,
      profileColumns,
      effectiveProfiles,
      keyPrefix: '',
      revealSecrets: false,
    };

    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'Spring config matrix',
        vscode.ViewColumn.Beside,
        { enableScripts: true, retainContextWhenHidden: true },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
      });
      this.panel.webview.onDidReceiveMessage((msg: unknown) => {
        void this.onMessage(msg);
      });
    }

    this.panel.title = `Config matrix — ${mod?.moduleName ?? params.moduleId}`;
    await this.refreshHtml();
    this.panel.reveal();
  }

  private async onMessage(msg: unknown): Promise<void> {
    if (!this.state || !msg || typeof msg !== 'object') {
      return;
    }
    const m = msg as { type?: string; file?: string; line?: number; keyPrefix?: string };
    if (m.type === 'openLocation' && m.file) {
      await openAtLocation({ file: m.file, line: m.line ?? 1 });
      return;
    }
    if (m.type === 'setKeyPrefix' && typeof m.keyPrefix === 'string') {
      this.state = { ...this.state, keyPrefix: m.keyPrefix };
      await this.refreshHtml();
      return;
    }
    if (m.type === 'toggleRevealSecrets') {
      const { maskMode } = readMaskingFromConfiguration((k) =>
        vscode.workspace.getConfiguration().get(k),
      );
      if (maskMode === 'off') {
        return;
      }
      this.state = { ...this.state, revealSecrets: !this.state.revealSecrets };
      await this.refreshHtml();
    }
  }

  private async refreshHtml(): Promise<void> {
    if (!this.panel || !this.state) {
      return;
    }
    const snap = this.scanService.getSnapshot();
    const scan = snap.result;
    if (!scan) {
      this.panel.webview.html = '<p>Scan not ready</p>';
      return;
    }

    const { maskMode, sensitiveProfiles } = readMaskingFromConfiguration((k) =>
      vscode.workspace.getConfiguration().get(k),
    );

    const model = await buildConfigMatrixModel(scan as ProjectScanResult, {
      moduleId: this.state.moduleId,
      profileColumns: this.state.profileColumns,
      effectiveProfiles: this.state.effectiveProfiles,
      keyPrefix: this.state.keyPrefix,
      maskMode,
      sensitiveProfiles,
      revealSecrets: this.state.revealSecrets,
    });

    const nonce = String(Date.now());
    const canRevealSecrets = maskMode !== 'off';
    this.panel.webview.html = renderConfigMatrixHtml(model, {
      nonce,
      canRevealSecrets,
      revealSecrets: this.state.revealSecrets,
    });
  }
}