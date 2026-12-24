import type { JmixNavigatorApi } from 'jmix-navigator/api';
import crypto from 'node:crypto';
import * as vscode from 'vscode';

import { adaptFocusGraphToPoincare } from './adapt-focus-graph.js';
import { DEFAULT_KIND_FILTER, type FocusKindBucket } from './kinds.js';
import {
  entityNameFromNodeId,
  isEntityKind,
  isViewKind,
  kindFromMetadata,
  viewIdFromNodeId,
} from './node-actions.js';
import { vscodeThemeToStarTree } from './theme.js';
import type { ExtensionToWebviewMessage } from './webview/messages.js';
import { parseWebviewMessage } from './webview/messages.js';
import { renderStartreeHtml } from './webview/render-startree-html.js';

const VIEW_TYPE = 'jmixNavigatorStartree.focusView';

export class FocusViewPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private centerId: string | undefined;
  private depth: 1 | 2 = 1;
  private maxNodes: 40 | 80 | 120 = 80;
  private kindFilter: Record<FocusKindBucket, boolean> = { ...DEFAULT_KIND_FILTER };
  private lastGraphNodeById = new Map<string, { kind: string; label: string; metadata: Record<string, unknown> }>();
  private webviewReady = false;
  private pendingPost: ExtensionToWebviewMessage | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getApi: () => Promise<JmixNavigatorApi | undefined>,
  ) {
    this.disposables.push(
      vscode.window.onDidChangeActiveColorTheme(() => {
        void this.postTheme();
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

  async reveal(centerId?: string): Promise<void> {
    if (centerId) {
      this.centerId = centerId;
    }
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'Jmix Navigator StarTree',
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [this.extensionUri],
        },
      );
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.webviewReady = false;
      });
      this.panel.webview.onDidReceiveMessage((raw: unknown) => {
        void this.onMessage(raw);
      });
      this.webviewReady = false;
      this.setHtml();
    }
    this.panel.reveal(vscode.ViewColumn.Beside);
    if (this.centerId) {
      await this.reload(this.centerId);
    }
  }

  async reload(centerId?: string): Promise<void> {
    const api = await this.getApi();
    if (!api || !this.panel) {
      return;
    }
    const focusId = centerId ?? this.centerId;
    if (!focusId) {
      await this.postGraph(undefined, 'Pick a focus target.');
      return;
    }
    this.centerId = focusId;
    const graph = await api.getFocusGraph(focusId, {
      depth: this.depth,
      maxNodes: this.maxNodes,
      excludeWildcardRoles: true,
    });
    for (const n of graph?.nodes ?? []) {
      this.lastGraphNodeById.set(n.id, {
        kind: n.kind,
        label: n.label,
        metadata: { ...n.metadata, kind: n.kind, module: n.module },
      });
    }
    const adapted = adaptFocusGraphToPoincare(graph, { kindFilter: this.kindFilter });
    const label =
      this.lastGraphNodeById.get(focusId)?.label ??
      graph?.nodes.find((n) => n.id === focusId)?.label ??
      focusId;
    await this.postGraph(graph, undefined, adapted, label);
  }

  subscribeToModelRefresh(api: JmixNavigatorApi): vscode.Disposable {
    return api.onDidRefreshModel(() => {
      if (this.panel && this.centerId) {
        void this.reload(this.centerId);
      }
    });
  }

  private setHtml(): void {
    if (!this.panel) {
      return;
    }
    const nonce = crypto.randomBytes(16).toString('base64');
    const webview = this.panel.webview;
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'main.js'),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview', 'style.css'),
    );
    this.panel.webview.html = renderStartreeHtml({
      nonce,
      cspSource: webview.cspSource,
      scriptUri: scriptUri.toString(),
      styleUri: styleUri.toString(),
    });
  }

  private async postTheme(): Promise<void> {
    const theme = vscodeThemeToStarTree(vscode.window.activeColorTheme.kind);
    await this.postMessage({ type: 'setTheme', theme });
  }

  private async postGraph(
    graph: Awaited<ReturnType<JmixNavigatorApi['getFocusGraph']>>,
    notice?: string,
    adapted = adaptFocusGraphToPoincare(graph, { kindFilter: this.kindFilter }),
    breadcrumb?: string,
  ): Promise<void> {
    const theme = vscodeThemeToStarTree(vscode.window.activeColorTheme.kind);
    const crumb =
      breadcrumb ??
      (graph?.nodes.find((n) => n.id === graph.centerId)?.label ?? graph?.centerId ?? '');
    const msg: ExtensionToWebviewMessage = {
      type: 'setGraph',
      graph: adapted,
      breadcrumb: crumb,
      canBack: false,
      canForward: false,
      depth: this.depth,
      maxNodes: this.maxNodes,
      kindFilter: { ...this.kindFilter },
      theme,
      notice,
    };
    await this.postMessage(msg);
  }

  private async postMessage(msg: ExtensionToWebviewMessage): Promise<void> {
    if (!this.panel) {
      return;
    }
    if (!this.webviewReady) {
      this.pendingPost = msg;
      return;
    }
    await this.panel.webview.postMessage(msg);
  }

  private async onMessage(raw: unknown): Promise<void> {
    const msg = parseWebviewMessage(raw);
    if (!msg) {
      return;
    }
    const api = await this.getApi();
    if (!api) {
      return;
    }

    switch (msg.type) {
      case 'ready':
        this.webviewReady = true;
        if (this.pendingPost) {
          const pending = this.pendingPost;
          this.pendingPost = undefined;
          await this.panel?.webview.postMessage(pending);
        } else if (this.centerId) {
          await this.reload(this.centerId);
        }
        break;
      case 'navigate':
        // Back/forward is handled inside the webview via PoincareViewer history.
        break;
      case 'setDepth':
        this.depth = msg.depth;
        if (this.centerId) {
          await this.reload(this.centerId);
        }
        break;
      case 'setMaxNodes':
        this.maxNodes = msg.maxNodes;
        if (this.centerId) {
          await this.reload(this.centerId);
        }
        break;
      case 'toggleKind':
        this.kindFilter = { ...this.kindFilter, [msg.bucket]: msg.enabled };
        if (this.centerId) {
          await this.reload(this.centerId);
        }
        break;
      case 'focusHere':
        this.centerId = msg.nodeId;
        await this.reload(msg.nodeId);
        break;
      case 'nodeSelected':
        break;
      case 'openSource': {
        const meta = this.lastGraphNodeById.get(msg.nodeId)?.metadata;
        const file = typeof meta?.file === 'string' ? meta.file : undefined;
        const line = typeof meta?.line === 'number' ? meta.line : 1;
        if (file) {
          await api.openSourceLocation(file, line);
        } else {
          void vscode.window.showWarningMessage('No source location for this node.');
        }
        break;
      }
      case 'openUiNav': {
        const node = this.lastGraphNodeById.get(msg.nodeId);
        const kind = node?.kind ?? kindFromMetadata(node?.metadata);
        const viewId = viewIdFromNodeId(msg.nodeId);
        if (!isViewKind(String(kind)) || !viewId) {
          void vscode.window.showWarningMessage('UI navigation map is available for view nodes only.');
          return;
        }
        await api.openUiNavigationMap(viewId);
        break;
      }
      case 'openEntitySlice': {
        const entity = entityNameFromNodeId(msg.nodeId);
        const node = this.lastGraphNodeById.get(msg.nodeId);
        const kind = node?.kind ?? kindFromMetadata(node?.metadata);
        if (!entity || !isEntityKind(String(kind))) {
          void vscode.window.showWarningMessage('Entity slice is available for entity nodes only.');
          return;
        }
        await api.openEntitySlice(entity);
        break;
      }
      default:
        break;
    }
  }
}