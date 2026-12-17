import * as vscode from 'vscode';

import { DebouncedPathQueue } from './path-queue.js';
import type { ScanService } from './scan-service.js';
import { shouldWatchPath } from './rescan-extensions.js';

const DEBOUNCE_MS = 250;

const WATCH_GLOB = '**/*.{java,xml,properties,gradle,kts,yml,yaml}';

export class ProjectWatcher implements vscode.Disposable {
  private readonly queue: DebouncedPathQueue;
  private readonly watchers: vscode.FileSystemWatcher[] = [];

  constructor(
    private readonly scanService: ScanService,
    workspaceRoot: string,
  ) {
    this.queue = new DebouncedPathQueue(DEBOUNCE_MS, (operations) =>
      this.scanService.applyPathOperations(workspaceRoot, operations),
    );

    const pattern = new vscode.RelativePattern(workspaceRoot, WATCH_GLOB);
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    this.watchers.push(watcher);

    watcher.onDidChange((uri) => this.onFileEvent('update', uri));
    watcher.onDidCreate((uri) => this.onFileEvent('update', uri));
    watcher.onDidDelete((uri) => this.onFileEvent('remove', uri));
  }

  private onFileEvent(type: 'update' | 'remove', uri: vscode.Uri): void {
    const fsPath = uri.fsPath;
    if (!shouldWatchPath(fsPath)) {
      return;
    }
    this.queue.schedule({ type, path: fsPath });
  }

  dispose(): void {
    this.queue.dispose();
    for (const w of this.watchers) {
      w.dispose();
    }
    this.watchers.length = 0;
  }
}