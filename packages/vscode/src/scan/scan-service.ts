import {
  buildSpringConfigIndex,
  createProjectSession,
  type ProjectIndex,
  type ProjectScanResult,
  type SpringConfigIndex,
} from '@jmix-navigator/core';
import * as vscode from 'vscode';

import type { PathQueueOperation } from './path-queue.js';

export type ScanState = 'idle' | 'scanning' | 'updating' | 'error';

export interface ScanSnapshot {
  state: ScanState;
  result?: ProjectScanResult;
  springConfigIndex?: SpringConfigIndex;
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
  private warnedNonJmix = false;
  private session: ProjectIndex | undefined;
  private mutationTail: Promise<void> = Promise.resolve();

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

  private enqueueMutation<T>(label: ScanState, job: () => Promise<T>): Promise<T> {
    const run = this.mutationTail.then(async () => {
      if (label === 'scanning') {
        this.setSnapshot({ state: 'scanning', error: undefined });
      } else if (label === 'updating') {
        this.setSnapshot({ state: 'updating', error: undefined });
      }
      return job();
    });
    this.mutationTail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async ensureSession(workspaceRoot: string): Promise<ProjectIndex> {
    const root = workspaceRoot;
    if (this.session && this.snapshot.workspaceRoot === root) {
      return this.session;
    }
    this.session = await createProjectSession(root);
    this.setSnapshot({ workspaceRoot: root });
    return this.session;
  }

  async refresh(workspaceRoot: string): Promise<void> {
    await this.enqueueMutation('scanning', async () => {
      try {
        const session = await this.ensureSession(workspaceRoot);
        const result = await session.refresh();
        const springConfigIndex = result.jmix.isJmixProject
          ? await buildSpringConfigIndex(result)
          : undefined;
        this.setSnapshot({ state: 'idle', result, springConfigIndex, workspaceRoot, error: undefined });
        this.maybeWarnNonJmix(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.setSnapshot({ state: 'error', error: message, workspaceRoot });
      }
    });
  }

  async applyPathOperations(
    workspaceRoot: string,
    operations: PathQueueOperation[],
  ): Promise<void> {
    if (operations.length === 0) {
      return;
    }
    await this.enqueueMutation('updating', async () => {
      try {
        const session = await this.ensureSession(workspaceRoot);
        let result: ProjectScanResult | undefined;
        for (const op of operations) {
          if (op.type === 'update') {
            result = await session.updateFile(op.path);
          } else {
            result = await session.removeFile(op.path);
          }
        }
        if (result) {
          const springConfigIndex = result.jmix.isJmixProject
            ? await buildSpringConfigIndex(result)
            : undefined;
          this.setSnapshot({
            state: 'idle',
            result,
            springConfigIndex,
            workspaceRoot,
            error: undefined,
          });
          this.maybeWarnNonJmix(result);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.setSnapshot({ state: 'error', error: message, workspaceRoot });
      }
    });
  }

  private maybeWarnNonJmix(result: ProjectScanResult): void {
    if (!result.jmix.isJmixProject && !this.warnedNonJmix) {
      this.warnedNonJmix = true;
      void vscode.window.showInformationMessage(
        'Jmix Navigator: no Jmix Gradle plugin detected in this workspace.',
      );
    }
  }

  dispose(): void {
    this.listeners.clear();
    this.session = undefined;
  }
}