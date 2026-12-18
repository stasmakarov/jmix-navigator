import type * as vscode from 'vscode';

import { filterJmixWorkspaceFolders } from './jmix-workspace.js';
import {
  createMcpStdioServerDefinition,
  mcpServerLabelForFolder,
} from './vscode-definition.js';

export async function collectMcpStdioDefinitions(
  extensionPath: string,
  extensionVersion: string,
  folders: readonly vscode.WorkspaceFolder[] | undefined,
  token?: vscode.CancellationToken,
): Promise<vscode.McpStdioServerDefinition[]> {
  const jmixFolders = await filterJmixWorkspaceFolders(folders, token);
  return jmixFolders.map((folder) =>
    createMcpStdioServerDefinition(
      mcpServerLabelForFolder(folder, jmixFolders.length),
      extensionPath,
      folder.uri.fsPath,
      extensionVersion,
    ),
  );
}