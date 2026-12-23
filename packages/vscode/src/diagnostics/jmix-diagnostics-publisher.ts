import * as vscode from 'vscode';

import type { ScanService, ScanSnapshot } from '../scan/scan-service.js';
import { collectJmixDiagnostics } from './collect-jmix-diagnostics.js';
import {
  groupDiagnosticsByUri,
  mapArchitectureFindingToDiagnostic,
  mapConsistencyFindingToDiagnostic,
  mapRoleMenuFindingToDiagnostic,
} from './map-vscode-diagnostics.js';

export const JMIX_DIAGNOSTIC_COLLECTION_ID = 'jmix-navigator';

export class JmixDiagnosticsPublisher implements vscode.Disposable {
  private readonly collection: vscode.DiagnosticCollection | undefined;
  private refreshChain: Promise<void> = Promise.resolve();

  constructor(private readonly scanService: ScanService) {
    const create = vscode.languages?.createDiagnosticCollection;
    if (typeof create === 'function') {
      this.collection = create.call(vscode.languages, JMIX_DIAGNOSTIC_COLLECTION_ID);
    }
  }

  attach(): vscode.Disposable {
    if (!this.collection) {
      return new vscode.Disposable(() => undefined);
    }
    return this.scanService.onChange((snap) => {
      void this.scheduleRefresh(snap);
    });
  }

  private scheduleRefresh(snap: ScanSnapshot): Promise<void> {
    this.refreshChain = this.refreshChain.then(() => this.refresh(snap));
    return this.refreshChain;
  }

  private async refresh(snap: ScanSnapshot): Promise<void> {
    const collection = this.collection;
    if (!collection) {
      return;
    }
    if (!snap.result || !snap.workspaceRoot || snap.state === 'error') {
      collection.clear();
      return;
    }

    const folder =
      vscode.workspace.workspaceFolders?.find((f) => f.uri.fsPath === snap.workspaceRoot) ??
      vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      collection.clear();
      return;
    }

    try {
      const { items } = await collectJmixDiagnostics({
        workspaceRoot: snap.workspaceRoot,
        scan: snap.result,
      });

      const mapped: Array<{ uri: vscode.Uri; diagnostic: vscode.Diagnostic }> = [];
      for (const item of items) {
        if (item.category === 'consistency') {
          const one = mapConsistencyFindingToDiagnostic(snap.workspaceRoot, folder, item.finding);
          if (one) {
            mapped.push(one);
          }
        } else if (item.category === 'architecture') {
          mapped.push(...mapArchitectureFindingToDiagnostic(snap.workspaceRoot, folder, item.finding));
        } else {
          const one = mapRoleMenuFindingToDiagnostic(snap.workspaceRoot, folder, item.finding);
          if (one) {
            mapped.push(one);
          }
        }
      }

      const grouped = groupDiagnosticsByUri(mapped);
      collection.clear();
      for (const [key, diagnostics] of grouped) {
        collection.set(vscode.Uri.parse(key), diagnostics);
      }
    } catch {
      collection.clear();
    }
  }

  dispose(): void {
    this.collection?.dispose();
  }
}