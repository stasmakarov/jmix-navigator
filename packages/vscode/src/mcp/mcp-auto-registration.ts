import * as fs from 'node:fs/promises';
import path from 'node:path';
import * as vscode from 'vscode';

import {
  bundledMcpCliPath,
  buildBundledMcpLaunch,
} from './bundled-server.js';
import {
  jmixMcpJsonArgsForWorkspace,
  mergeJmixNavigatorIntoMcpJson,
} from './cursor-mcp-json.js';
import {
  MCP_DEFINITION_PROVIDER_ID,
  MCP_ENABLED_CONFIG,
} from './constants.js';
import {
  shouldUseCursorMcpExtensionApi,
  shouldUseVsCodeMcpDefinitionProvider,
} from './feature-detection.js';
import { collectMcpStdioDefinitions } from './collect-definitions.js';
import {
  cursorMcpServerNameForFolder,
  filterJmixWorkspaceFolders,
} from './jmix-workspace.js';
import type { CursorMcpExtensionApi } from '../types/vscode.cursor.js';
import { getCursorMcpApi } from './mcp-runtime.js';

export class McpAutoRegistration implements vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  private readonly disposables: vscode.Disposable[] = [];
  private cursorRegisteredNames: string[] = [];
  private refreshInFlight: Promise<void> | undefined;
  private disposed = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
  ) {
    this.disposables.push(this.changeEmitter);

    if (shouldUseVsCodeMcpDefinitionProvider()) {
      this.disposables.push(
        vscode.lm.registerMcpServerDefinitionProvider(MCP_DEFINITION_PROVIDER_ID, {
          onDidChangeMcpServerDefinitions: this.changeEmitter.event,
          provideMcpServerDefinitions: (token) => this.provideVsCodeDefinitions(token),
        }),
      );
    }

    this.disposables.push(
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.scheduleRefresh()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration(MCP_ENABLED_CONFIG)) {
          this.scheduleRefresh();
        }
      }),
    );

    this.disposables.push(
      vscode.commands.registerCommand('jmixNavigator.configureCursorMcp', () =>
        this.configureCursorMcpJson(),
      ),
    );

    this.scheduleRefresh();
  }

  scheduleRefresh(): void {
    this.refreshInFlight = (this.refreshInFlight ?? Promise.resolve())
      .then(() => this.refreshCursorRegistrations())
      .catch((err) => {
        console.error('Jmix Navigator MCP refresh failed:', err);
      });
  }

  dispose(): void {
    this.disposed = true;
    this.unregisterCursorServers();
    for (const d of this.disposables) {
      d.dispose();
    }
  }

  private isEnabled(): boolean {
    return vscode.workspace.getConfiguration().get<boolean>(MCP_ENABLED_CONFIG) !== false;
  }

  private async provideVsCodeDefinitions(
    token: vscode.CancellationToken,
  ): Promise<vscode.McpStdioServerDefinition[]> {
    if (!this.isEnabled()) {
      return [];
    }
    const version = this.context.extension.packageJSON.version as string;
    return collectMcpStdioDefinitions(
      this.context.extensionPath,
      version,
      vscode.workspace.workspaceFolders,
      token,
    );
  }

  private async refreshCursorRegistrations(): Promise<void> {
    if (this.disposed) {
      return;
    }
    this.changeEmitter.fire();
    if (!shouldUseCursorMcpExtensionApi()) {
      this.unregisterCursorServers();
      return;
    }
    const api = getCursorMcpApi();
    if (!api) {
      return;
    }
    this.unregisterCursorServers(api);

    if (!this.isEnabled()) {
      return;
    }

    const jmixFolders = await filterJmixWorkspaceFolders(vscode.workspace.workspaceFolders);
    if (this.disposed) {
      // Disposed while detecting Jmix folders: do not register servers nobody will unregister.
      return;
    }
    const names: string[] = [];
    for (const folder of jmixFolders) {
      const name = cursorMcpServerNameForFolder(folder, jmixFolders.length);
      const { command, args } = buildBundledMcpLaunch(
        this.context.extensionPath,
        folder.uri.fsPath,
      );
      api.registerServer({
        name,
        server: {
          command,
          args,
          env: {},
        },
      });
      names.push(name);
    }
    this.cursorRegisteredNames = names;
  }

  private unregisterCursorServers(api: CursorMcpExtensionApi = getCursorMcpApi()!): void {
    for (const name of this.cursorRegisteredNames) {
      try {
        api.unregisterServer(name);
      } catch {
        /* ignore missing server */
      }
    }
    this.cursorRegisteredNames = [];
  }

  async configureCursorMcpJson(): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      void vscode.window.showWarningMessage(
        'Jmix Navigator: open a workspace folder before configuring MCP.',
      );
      return;
    }

    if (!(await filterJmixWorkspaceFolders([folder])).length) {
      void vscode.window.showWarningMessage(
        'Jmix Navigator: current workspace folder does not look like a Jmix project.',
      );
      return;
    }

    const mcpDir = path.join(folder.uri.fsPath, '.cursor');
    const mcpFile = path.join(mcpDir, 'mcp.json');
    let existing: string | undefined;
    try {
      existing = await fs.readFile(mcpFile, 'utf8');
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        void vscode.window.showErrorMessage(
          `Jmix Navigator: could not read ${mcpFile}: ${code ?? err}`,
        );
        return;
      }
    }

    const cliPath = bundledMcpCliPath(this.context.extensionPath);
    const { command } = buildBundledMcpLaunch(this.context.extensionPath, folder.uri.fsPath);
    const merge = mergeJmixNavigatorIntoMcpJson(existing, {
      command,
      args: jmixMcpJsonArgsForWorkspace(cliPath),
    });
    if (!merge.ok) {
      void vscode.window.showErrorMessage(
        `Jmix Navigator: invalid ${mcpFile}: ${merge.error}`,
      );
      return;
    }

    await fs.mkdir(mcpDir, { recursive: true });
    if (merge.changed) {
      await fs.writeFile(mcpFile, merge.content, 'utf8');
      void vscode.window.showInformationMessage(
        `Updated ${path.relative(folder.uri.fsPath, mcpFile)} for Jmix Navigator MCP.`,
      );
    } else {
      void vscode.window.showInformationMessage(
        'Jmix Navigator MCP entry is already up to date in .cursor/mcp.json.',
      );
    }
  }
}