import * as vscode from 'vscode';

export function getPrimaryWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  return vscode.workspace.workspaceFolders?.[0];
}

export function getWorkspaceRootPath(): string | undefined {
  return getPrimaryWorkspaceFolder()?.uri.fsPath;
}