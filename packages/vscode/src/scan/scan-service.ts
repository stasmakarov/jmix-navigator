import { scanProject, type ProjectScanResult } from '@jmix-navigator/core';
import * as vscode from 'vscode';

export type ScanState = 'idle' | 'scanning' | 'error';

export interface ScanSnapshot {
  state: ScanState;
  result?: ProjectScanResult;
  error?: string;
  workspaceRoot: string;
}

type ScanListener = (snapshot: ScanSnapshot) => void;

export class ScanService implements vscode.Disposable {
  private snapshot: ScanSnapshot = {
    state: 'idle',
    workspaceRoot: '',
  };

  private readonly listeners = new Set<ScanListener>();
  private scanGeneration = 0;
  private warnedNonJmix = false;

  onChange(listener: ScanListener): vscode.Disposable {
    this.listeners.add(listener);
    listener(this.snapshot);
    return new vscode.Disposable(() => this.listeners.delete(listener));
  }

  getSnapshot(): ScanSnapshot {
    return this.snapshot;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private setSnapshot(partial: Partial<ScanSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    this.emit();
  }

  async refresh(workspaceRoot: string): Promise<void> {
    const generation = ++this.scanGeneration;
    this.setSnapshot({ state: 'scanning', workspaceRoot, error: undefined });

    try {
      const result = await scanProject(workspaceRoot);
      if (generation !== this.scanGeneration) {
        return;
      }
      this.setSnapshot({ state: 'idle', result, workspaceRoot });
      if (!result.jmix.isJmixProject && !this.warnedNonJmix) {
        this.warnedNonJmix = true;
        void vscode.window.showInformationMessage(
          'Jmix Navigator: no Jmix Gradle plugin detected in this workspace.',
        );
      }
    } catch (err) {
      if (generation !== this.scanGeneration) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      this.setSnapshot({ state: 'error', error: message, workspaceRoot });
    }
  }

  dispose(): void {
    this.listeners.clear();
  }
}