import { type ProjectScanResult, type SpringConfigIndex } from '@jmix-navigator/core';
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
export declare class ScanService implements vscode.Disposable {
    private snapshot;
    private readonly listeners;
    private warnedNonJmix;
    private session;
    private mutationTail;
    onChange(listener: ScanListener): vscode.Disposable;
    getSnapshot(): ScanSnapshot;
    private emit;
    private setSnapshot;
    private enqueueMutation;
    private ensureSession;
    refresh(workspaceRoot: string): Promise<void>;
    applyPathOperations(workspaceRoot: string, operations: PathQueueOperation[]): Promise<void>;
    private maybeWarnNonJmix;
    dispose(): void;
}
export {};
//# sourceMappingURL=scan-service.d.ts.map