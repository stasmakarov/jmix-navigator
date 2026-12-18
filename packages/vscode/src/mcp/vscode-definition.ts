import * as vscode from 'vscode';

import { buildBundledMcpLaunch } from './bundled-server.js';

export function createMcpStdioServerDefinition(
  label: string,
  extensionPath: string,
  workspaceRoot: string,
  extensionVersion: string,
): vscode.McpStdioServerDefinition {
  const { command, args } = buildBundledMcpLaunch(extensionPath, workspaceRoot);
  return new vscode.McpStdioServerDefinition(label, command, args, {}, extensionVersion);
}

export function mcpServerLabelForFolder(
  folder: vscode.WorkspaceFolder,
  jmixFolderCount: number,
): string {
  if (jmixFolderCount <= 1) {
    return 'Jmix Navigator';
  }
  return `Jmix Navigator (${folder.name})`;
}