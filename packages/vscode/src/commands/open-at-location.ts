import * as path from 'node:path';

import * as vscode from 'vscode';

import {
  editorLineFromOneBased,
  toUriJoinSegments,
} from './open-at-location-utils.js';

import type { OpenAtLocationHistoryHint } from '../navigation-entry.js';

export interface OpenAtLocationArgs {
  /** Repo-relative POSIX or platform path segment. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** When set (tree navigation), records a visit in back/forward history. */
  history?: OpenAtLocationHistoryHint;
}

export {
  editorLineFromOneBased,
  normalizeRepoRelativeFile,
  toUriJoinSegments,
} from './open-at-location-utils.js';

export async function openAtLocation(
  args: OpenAtLocationArgs,
  folder?: vscode.WorkspaceFolder,
): Promise<void> {
  const wsFolder = folder ?? vscode.workspace.workspaceFolders?.[0];
  if (!wsFolder) {
    void vscode.window.showErrorMessage('Jmix Navigator: no workspace folder open.');
    return;
  }

  const segments = toUriJoinSegments(args.file);
  if (segments.length === 0) {
    void vscode.window.showErrorMessage('Jmix Navigator: invalid file path.');
    return;
  }

  const uri =
    segments.length === 1
      ? vscode.Uri.joinPath(wsFolder.uri, segments[0]!)
      : vscode.Uri.joinPath(wsFolder.uri, ...segments);

  const doc = await vscode.workspace.openTextDocument(uri);
  const editor = await vscode.window.showTextDocument(doc, { preview: false });
  const zeroBasedLine = editorLineFromOneBased(args.line);
  const position = new vscode.Position(zeroBasedLine, 0);
  editor.selection = new vscode.Selection(position, position);
  editor.revealRange(
    new vscode.Range(position, position),
    vscode.TextEditorRevealType.InCenter,
  );

  // Absolute paths outside workspace are not supported in P0-7; log if join looks wrong.
  if (path.isAbsolute(args.file)) {
    void vscode.window.showWarningMessage(
      `Jmix Navigator: expected repo-relative path, got absolute: ${args.file}`,
    );
  }
}