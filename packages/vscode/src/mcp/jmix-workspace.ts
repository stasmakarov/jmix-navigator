import { detectJmixProject, discoverGradleModules } from '@jmix-navigator/core';
import path from 'node:path';
import type * as vscode from 'vscode';

export async function isJmixWorkspaceRoot(workspaceRoot: string): Promise<boolean> {
  const root = path.resolve(workspaceRoot);
  const { buildFiles } = await discoverGradleModules(root);
  const jmix = await detectJmixProject(root, buildFiles);
  return jmix.isJmixProject;
}

export async function filterJmixWorkspaceFolders(
  folders: readonly vscode.WorkspaceFolder[] | undefined,
  token?: vscode.CancellationToken,
): Promise<vscode.WorkspaceFolder[]> {
  if (!folders?.length) {
    return [];
  }
  const jmixFolders: vscode.WorkspaceFolder[] = [];
  for (const folder of folders) {
    if (token?.isCancellationRequested) {
      break;
    }
    if (await isJmixWorkspaceRoot(folder.uri.fsPath)) {
      jmixFolders.push(folder);
    }
  }
  return jmixFolders;
}

export function cursorMcpServerNameForFolder(
  folder: vscode.WorkspaceFolder,
  jmixFolderCount: number,
): string {
  if (jmixFolderCount <= 1) {
    return 'jmix-navigator';
  }
  const safe = folder.name.replace(/[^a-zA-Z0-9._-]+/g, '-');
  return `jmix-navigator-${safe}`;
}